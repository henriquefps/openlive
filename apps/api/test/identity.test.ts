// SPDX-License-Identifier: AGPL-3.0-only
import { exports } from 'cloudflare:workers';
import { beforeAll, describe, expect, it } from 'vitest';
import { MAX_IMAGE_BYTES } from '../src/api/image-upload';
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
