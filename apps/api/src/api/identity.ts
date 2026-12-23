// SPDX-License-Identifier: AGPL-3.0-only
import { Hono } from 'hono';
import { z } from 'zod';
import { iconKey, iconPath, type Identity, readIdentity, saveIdentity } from '../db/identity';
import { ApiError } from '../errors';
import { platformAdmin } from './admin';
import { type AppEnv, body } from './context';
import { imageBody } from './image-upload';

// The instance's name and icon (ADR 0064, docs/PROTOCOL.md 11.9). The platform admin sets them;
// anyone may see them, because the app shows them before anyone signs in.

export const identity = new Hono<AppEnv>();

export const INSTANCE_NAME_MAX = 60;
const VERSION = /^[a-z0-9]{1,16}$/;
/** Control characters, and the marks that reverse the direction of a text to disguise it. */
// eslint-disable-next-line no-control-regex
const INVISIBLE = /[\u0000-\u001f\u007f-\u009f\u200e\u200f\u202a-\u202e\u2066-\u2069]/g;

const nameInput = z.strictObject({
  /** Null: back to the host. */
  name: z
    .string()
    .transform((s) => s.replace(INVISIBLE, ' ').trim())
    .pipe(z.string().min(1).max(INSTANCE_NAME_MAX))
    .nullable(),
});

const view = ({ name, icon }: Identity) => ({ name, iconUrl: icon && iconPath(icon) });

/** GET /api/admin/identity: `{ name, iconUrl }`, each null while it is the default. */
identity.get('/admin/identity', async (c) => {
  await platformAdmin(c, 'platform.settings.update', {});
  return c.json(view(await readIdentity(c.env.DB)));
});

/** PUT /api/admin/identity { name }. */
identity.put('/admin/identity', async (c) => {
  const user = await platformAdmin(c, 'platform.settings.update', {});
  const { name } = await body(c, nameInput);
  const next = { ...(await readIdentity(c.env.DB)), name };
  await saveIdentity(c.env.DB, next, user.id, Date.now());
  return c.json(view(next));
});

/** PUT /api/admin/identity/icon: the body is the picture, with the checks of a profile photo. */
identity.put('/admin/identity/icon', async (c) => {
  const user = await platformAdmin(c, 'platform.settings.update', {});
  const { type, bytes } = await imageBody(c);
  const now = Date.now();
  const before = await readIdentity(c.env.DB);
  const next = { ...before, icon: now.toString(36) };
  await c.env.THUMBNAILS.put(iconKey(next.icon), bytes, { httpMetadata: { contentType: type } });
  await saveIdentity(c.env.DB, next, user.id, now);
  if (before.icon && before.icon !== next.icon) {
    await c.env.THUMBNAILS.delete(iconKey(before.icon));
  }
  return c.json(view(next));
});

/** DELETE /api/admin/identity/icon: back to the Openlive logo. */
identity.delete('/admin/identity/icon', async (c) => {
  const user = await platformAdmin(c, 'platform.settings.update', {});
  const before = await readIdentity(c.env.DB);
  const next = { ...before, icon: null };
  await saveIdentity(c.env.DB, next, user.id, Date.now());
  if (before.icon) await c.env.THUMBNAILS.delete(iconKey(before.icon));
  return c.json(view(next));
});

/** GET /api/instance/icon/:version: the icon, for anyone. A replaced or removed one is a 404. */
identity.get('/instance/icon/:version', async (c) => {
  const version = c.req.param('version');
  const icon = VERSION.test(version) ? await c.env.THUMBNAILS.get(iconKey(version)) : null;
  if (!icon) throw new ApiError(404, 'not_found');
  return new Response(icon.body, {
    headers: {
      'Content-Type': icon.httpMetadata?.contentType ?? 'image/webp',
      'X-Content-Type-Options': 'nosniff',
      'Cache-Control': 'public, max-age=31536000, immutable',
    },
  });
});
