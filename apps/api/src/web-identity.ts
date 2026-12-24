// SPDX-License-Identifier: AGPL-3.0-only
import type { Context } from 'hono';
import { iconKey, iconPath, readIdentity } from './db/identity';

// The two static files a browser reads to install the web app, with the instance's name and icon in
// them (ADR 0069). They keep the addresses the page has always named, so an installed app stays the
// same one. Without a name and an icon they are the files of the build.

type Ctx = Context<{ Bindings: Env }>;

/** One read of the database per browser in five minutes, however many pages it opens. */
const CACHE_CONTROL = 'public, max-age=300';

const buildFile = (c: Ctx, path: string) => c.env.ASSETS.fetch(new URL(path, c.req.url));

/** GET /manifest.webmanifest */
export async function webManifest(c: Ctx): Promise<Response> {
  const [file, { name, icon, shapes }] = await Promise.all([
    buildFile(c, '/manifest.webmanifest'),
    readIdentity(c.env.DB),
  ]);
  const manifest = {
    ...(await file.json<Record<string, unknown>>()),
    ...(name && { name, short_name: name }),
    ...(icon && {
      icons: [
        // What the web makes (lib/avatar-image.ts). The type matters: Chrome installs nothing without one.
        { src: iconPath(icon), sizes: '256x256', type: 'image/webp', purpose: 'any' },
        ...(shapes
          ? [
              {
                src: iconPath(icon, 'touch'),
                sizes: '192x192',
                type: 'image/png',
                purpose: 'any',
              },
              {
                src: iconPath(icon, 'maskable'),
                sizes: '384x384',
                type: 'image/png',
                purpose: 'maskable',
              },
            ]
          : []),
      ],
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
