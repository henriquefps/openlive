// SPDX-License-Identifier: AGPL-3.0-only
import type { Context } from 'hono';
import { HEAD_BYTES, sizeOf } from './api/image-upload';
import {
  ICON_SHAPES,
  type IconFile,
  type IconFiles,
  iconKey,
  iconPath,
  type IconShape,
  readIdentity,
  saveIconFiles,
} from './db/identity';

// The two static files a browser reads to install the web app, with the instance's name and icon in
// them (ADR 0069). They keep the addresses the page has always named, so an installed app stays the
// same one. Without a name and an icon they are the files of the build.

type Ctx = Context<{ Bindings: Env }>;

/** One read of the database per browser in five minutes, however many pages it opens. */
const CACHE_CONTROL = 'public, max-age=300';

const buildFile = (c: Ctx, path: string) => c.env.ASSETS.fetch(new URL(path, c.req.url));

/** For an icon stored before its files were described: looks at them once, and keeps the answer. */
async function learnIconFiles(
  env: Env,
  version: string,
  shapes: boolean,
): Promise<IconFiles | null> {
  const look = async (shape?: IconShape): Promise<IconFile | null> => {
    const head = await env.THUMBNAILS.get(iconKey(version, shape), {
      range: { offset: 0, length: HEAD_BYTES },
    });
    const type = head?.httpMetadata?.contentType;
    return head && type ? { type, sizes: sizeOf(type, await head.bytes()) } : null;
  };
  const [icon, touch, maskable] = await Promise.all([
    look(),
    shapes ? look('touch') : null,
    shapes ? look('maskable') : null,
  ]);
  if (!icon) return null;
  const files = { icon, ...(touch && { touch }), ...(maskable && { maskable }) };
  await saveIconFiles(env.DB, version, files);
  return files;
}

/** GET /manifest.webmanifest */
export async function webManifest(c: Ctx): Promise<Response> {
  const [file, { name, icon, shapes, files }] = await Promise.all([
    buildFile(c, '/manifest.webmanifest'),
    readIdentity(c.env.DB),
  ]);
  const known = files ?? (icon ? await learnIconFiles(c.env, icon, shapes) : null);
  const manifest = {
    ...(await file.json<Record<string, unknown>>()),
    ...(name && { name, short_name: name }),
    ...(icon && {
      icons: ([undefined, ...(shapes ? ICON_SHAPES : [])] as const).map((shape) => ({
        src: iconPath(icon, shape),
        // Chrome installs nothing whose icon has no type and size, or the wrong ones.
        ...known?.[shape ?? 'icon'],
        purpose: shape === 'maskable' ? 'maskable' : 'any',
      })),
    }),
  };
  return c.body(JSON.stringify(manifest), 200, {
    'Content-Type': 'application/manifest+json',
    'Cache-Control': CACHE_CONTROL,
  });
}

/** GET /apple-touch-icon.png: what an iPhone puts on the Home Screen. */
export async function touchIcon(c: Ctx): Promise<Response> {
  const { icon, shapes } = await readIdentity(c.env.DB);
  const own = icon && (await c.env.THUMBNAILS.get(iconKey(icon, shapes ? 'touch' : undefined)));
  const body = own ? own.body : (await buildFile(c, '/apple-touch-icon.png')).body;
  return new Response(body, {
    headers: {
      'Content-Type': (own && own.httpMetadata?.contentType) || 'image/png',
      'Cache-Control': CACHE_CONTROL,
    },
  });
}
