// SPDX-License-Identifier: AGPL-3.0-only
import { Hono } from 'hono';
import { z } from 'zod';
import {
  ICON_SHAPES,
  iconKey,
  iconPath,
  type IconFile,
  type IconFiles,
  type IconShape,
  type Identity,
  readIdentity,
  saveIdentity,
} from '../db/identity';
import { ApiError } from '../errors';
import { platformAdmin } from './admin';
import { type AppEnv, body, type Ctx } from './context';
import { imageBody, imageForm, type Picture, sizeOf } from './image-upload';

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

const iconKeys = (version: string) => [
  iconKey(version),
  ...ICON_SHAPES.map((shape) => iconKey(version, shape)),
];

/**
 * PUT /api/admin/identity/icon: the picture alone as the body, or a form with it (`icon`) and its
 * shapes (`touch`, `maskable`). Each has the checks of a profile photo.
 */
identity.put('/admin/identity/icon', async (c) => {
  const user = await platformAdmin(c, 'platform.settings.update', {});
  const form = c.req.header('Content-Type')?.toLowerCase().startsWith('multipart/form-data');
  const pictures: { icon: Picture } & Partial<Record<IconShape, Picture>> = form
    ? await imageForm(c, ['icon', ...ICON_SHAPES])
    : { icon: await imageBody(c) };
  const now = Date.now();
  const before = await readIdentity(c.env.DB);
  const version = now.toString(36);
  const file = ({ type, bytes }: Picture): IconFile => ({ type, sizes: sizeOf(type, bytes) });
  const files: IconFiles = { icon: file(pictures.icon) };
  for (const shape of ICON_SHAPES) {
    const picture = pictures[shape];
    if (picture) files[shape] = file(picture);
  }
  const next = { ...before, icon: version, shapes: Boolean(form), files };
  await Promise.all(
    ([undefined, ...ICON_SHAPES] as const).map(async (shape) => {
      const picture = pictures[shape ?? 'icon'];
      if (!picture) return;
      await c.env.THUMBNAILS.put(iconKey(version, shape), picture.bytes, {
        httpMetadata: { contentType: picture.type },
      });
    }),
  );
  await saveIdentity(c.env.DB, next, user.id, now);
  if (before.icon && before.icon !== next.icon) {
    await c.env.THUMBNAILS.delete(iconKeys(before.icon));
  }
  return c.json(view(next));
});

/** DELETE /api/admin/identity/icon: back to the Openlive logo. */
identity.delete('/admin/identity/icon', async (c) => {
  const user = await platformAdmin(c, 'platform.settings.update', {});
  const before = await readIdentity(c.env.DB);
  const next = { ...before, icon: null, shapes: false, files: null };
  await saveIdentity(c.env.DB, next, user.id, Date.now());
  if (before.icon) await c.env.THUMBNAILS.delete(iconKeys(before.icon));
  return c.json(view(next));
});

/** The icon, or one of its shapes, for anyone. A replaced or removed one is a 404. */
async function icon(c: Ctx, version: string, shape?: IconShape): Promise<Response> {
  const icon = VERSION.test(version) ? await c.env.THUMBNAILS.get(iconKey(version, shape)) : null;
  if (!icon) throw new ApiError(404, 'not_found');
  return new Response(icon.body, {
    headers: {
      'Content-Type': icon.httpMetadata?.contentType ?? 'image/webp',
      'X-Content-Type-Options': 'nosniff',
      'Cache-Control': 'public, max-age=31536000, immutable',
    },
  });
}

identity.get('/instance/icon/:version', (c) => icon(c, c.req.param('version')));
identity.get('/instance/icon/:version/:shape', (c) => {
  const shape = ICON_SHAPES.find((s) => s === c.req.param('shape'));
  if (!shape) throw new ApiError(404, 'not_found');
  return icon(c, c.req.param('version'), shape);
});
