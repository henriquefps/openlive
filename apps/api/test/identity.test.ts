// SPDX-License-Identifier: AGPL-3.0-only
import { env, exports } from 'cloudflare:workers';
import { beforeAll, describe, expect, it } from 'vitest';
import { MAX_IMAGE_BYTES } from '../src/api/image-upload';
import buildManifest from '../../web/public/manifest.webmanifest?raw';
import { DEV_USER_HEADER } from '../src/room/identity';
import { call, migrate, newUser } from './api-helpers';

// The instance's name and icon (ADR 0064): what it announces after the admin sets and removes
// them, and what it refuses to store.

let admin: string;
beforeAll(async () => {
  await migrate();
  admin = await newUser('admin', { platformAdmin: true });
});

const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3, 4]);

const get = (path: string) => exports.default.fetch(`http://localhost${path}`);
const announced = async () => {
  const { name, iconUrl } = (await (await get('/.well-known/openlive.json')).json()) as {
    name: string;
    iconUrl: string;
  };
  return { name, iconUrl };
};
const upload = (user: string, bytes: Uint8Array, type = 'image/png') =>
  exports.default.fetch('http://localhost/api/admin/identity/icon', {
    method: 'PUT',
    headers: { [DEV_USER_HEADER]: user, 'Content-Type': type },
    body: bytes,
  });

const DEFAULT = { name: 'localhost', iconUrl: 'http://localhost/icon-512.png' };

describe('the instance name and icon', () => {
  it('announces the name the admin gives, without tricks, and the host again after', async () => {
    expect(await announced()).toEqual(DEFAULT);
    const put = (name: string | null) => call('PUT', '/admin/identity', admin, { name });
    expect((await put('  Movie \u202eclub ')).status).toBe(200);
    expect((await announced()).name).toBe('Movie  club');
    expect((await put(' ')).status).toBe(400);
    expect((await put('x'.repeat(61))).status).toBe(400);
    await put(null);
    expect(await announced()).toEqual(DEFAULT);
  });

  it('announces a new address for every new icon, open to anyone, and the logo again after', async () => {
    expect((await upload(admin, PNG)).status).toBe(200);
    const first = (await announced()).iconUrl;
    expect(first).toMatch(/^http:\/\/localhost\/api\/instance\/icon\//);
    const icon = await get(new URL(first).pathname);
    expect(new Uint8Array(await icon.arrayBuffer())).toEqual(PNG);
    expect(icon.headers.get('Content-Type')).toBe('image/png');
    expect(icon.headers.get('X-Content-Type-Options')).toBe('nosniff');

    await new Promise((r) => setTimeout(r, 5));
    await upload(admin, new Uint8Array([...PNG, 5]));
    const second = (await announced()).iconUrl;
    expect(second).not.toBe(first);
    expect((await get(new URL(first).pathname)).status).toBe(404);

    expect((await call('DELETE', '/admin/identity/icon', admin)).status).toBe(200);
    expect(await announced()).toEqual(DEFAULT);
    expect((await get(new URL(second).pathname)).status).toBe(404);
  });

  it("puts them in the installed web app, and the build's own files again after", async () => {
    const manifest = async () => {
      const res = await get('/manifest.webmanifest');
      expect(res.headers.get('Content-Type')).toBe('application/manifest+json');
      return (await res.json()) as { name: string; icons: { src: string; purpose: string }[] };
    };
    const touch = async () =>
      new Uint8Array(await (await get('/apple-touch-icon.png')).arrayBuffer());
    const bytes = async (path: string) => new Uint8Array(await (await get(path)).arrayBuffer());
    const original = JSON.parse(buildManifest) as Awaited<ReturnType<typeof manifest>>;
    const logo = await touch();
    expect(logo.length).toBeGreaterThan(100);
    expect(await manifest()).toEqual(original);

    // A name only.
    await call('PUT', '/admin/identity', admin, { name: 'Movie club' });
    const named = { ...original, name: 'Movie club', short_name: 'Movie club' };
    expect(await manifest()).toEqual(named);
    expect(await touch()).toEqual(logo);

    // Both. Each shape is served where the manifest says, and an iPhone gets its own.
    const form = new FormData();
    const parts = ['icon', 'touch', 'maskable'].map((part, i) => {
      const picture = new Uint8Array([...PNG, i]);
      form.set(part, new File([picture], part, { type: 'image/png' }));
      return picture;
    });
    const sent = new Request('http://localhost/api/admin/identity/icon', {
      method: 'PUT',
      headers: { [DEV_USER_HEADER]: admin },
      body: form,
    });
    const body = await sent.arrayBuffer();
    const headers = new Headers(sent.headers);
    headers.set('Content-Length', String(body.byteLength));
    expect((await exports.default.fetch(sent.url, { method: 'PUT', headers, body })).status).toBe(
      200,
    );
    const both = await manifest();
    expect(both).toEqual({ ...named, icons: both.icons });
    expect(both.icons.map((i) => i.purpose)).toEqual(['any', 'any', 'maskable']);
    expect(await Promise.all(both.icons.map((i) => bytes(i.src)))).toEqual(parts);
    expect(await touch()).toEqual(parts[1]);

    // An icon only, sent alone: no shapes, and those of the one before are gone.
    await call('PUT', '/admin/identity', admin, { name: null });
    await upload(admin, PNG);
    const alone = await manifest();
    expect(alone).toEqual({ ...original, icons: alone.icons });
    expect(alone.icons.map((i) => i.purpose)).toEqual(['any']);
    expect(await touch()).toEqual(PNG);
    for (const { src } of both.icons) expect((await get(src)).status).toBe(404);

    await call('DELETE', '/admin/identity/icon', admin);
    expect(await manifest()).toEqual(original);
    expect(await touch()).toEqual(logo);
  });

  it('says in the manifest what each picture really is, also one stored before it was noted', async () => {
    // The first bytes of real pictures, made by ImageMagick.
    const file = (start: string) => Uint8Array.from(atob(start), (ch) => ch.charCodeAt(0));
    const icons = async () =>
      ((await (await get('/manifest.webmanifest')).json()) as { icons: object[] }).icons;
    const cases: [type: string, start: string, sizes?: string][] = [
      ['image/png', 'iVBORw0KGgoAAAANSUhEUgAAAQAAAAEAAQMAAABmvDolAAAAA1BMVA==', '256x256'],
      ['image/webp', 'UklGRqgAAABXRUJQVlA4IJwAAADQDgCdASoAAcgAPm02mUmkIqKhIA==', '256x200'],
      ['image/webp', 'UklGRiQAAABXRUJQVlA4TBgAAAAvK8ExAAfQodL2o/8BAEX6/58i+g==', '300x200'],
      ['image/webp', 'UklGRvYAAABXRUJQVlA4WAoAAAAQAAAANQEA0QAAQUxQSBIAAAABBw==', '310x210'],
      // No size: only a PNG and a WebP are measured.
      ['image/jpeg', '/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAMCAgICAgMCAgIDAwMDBA=='],
    ];
    for (const [type, start, sizes] of cases) {
      expect((await upload(admin, file(start), type)).status).toBe(200);
      const src = new URL((await announced()).iconUrl).pathname;
      const entry = { src, type, ...(sizes && { sizes }), purpose: 'any' };
      expect(await icons()).toEqual([entry]);

      await env.DB.prepare(
        `UPDATE platform_settings SET value_json = json_remove(value_json, '$.files') WHERE key = 'identity'`,
      ).run();
      expect(await icons()).toEqual([entry]);
      // Noted by that request: the next one does not need the bucket.
      await env.THUMBNAILS.delete(`instance/icon-${src.split('/').at(-1)}`);
      expect(await icons()).toEqual([entry]);
    }
    await call('DELETE', '/admin/identity/icon', admin);
  });

  it('refuses what is not a picture, what is too large, and anyone but the admin', async () => {
    const svg = new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"/>');
    expect((await upload(admin, svg, 'image/svg+xml')).status).toBe(415);
    expect((await upload(admin, svg, 'image/png')).status).toBe(415);
    const big = new Uint8Array(MAX_IMAGE_BYTES + 1);
    big.set(PNG);
    expect((await upload(admin, big)).status).toBe(413);
    const member = await newUser('member');
    expect((await upload(member, PNG)).status).toBe(403);
    expect((await call('PUT', '/admin/identity', member, { name: 'Mine' })).status).toBe(403);
    expect(await announced()).toEqual(DEFAULT);
  });
});
