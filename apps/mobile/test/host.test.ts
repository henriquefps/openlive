// SPDX-License-Identifier: AGPL-3.0-only
import { describe, expect, it } from 'vitest';
import { customIcon, hostLine, serverLabel } from '../src/lib/host.ts';
import { parseInstanceInfo } from '../src/lib/instance.ts';

// A server's name is whatever its admin typed (ADR 0064): the address must tell two apart.

const A = { origin: 'https://a.example.com', name: 'Friends' };
const B = { origin: 'https://b.example.com', name: 'friends ' };
const C = { origin: 'https://c.example.com', name: 'c.example.com' };

describe('how a server is shown', () => {
  it('tells two servers with the same name apart by their address', () => {
    expect([A, B, C].map(hostLine)).toEqual(['a.example.com', 'b.example.com', undefined]);
    expect(serverLabel(A, [A, C])).toBe('Friends');
    expect(serverLabel(A, [A, B, C])).toBe('Friends (a.example.com)');
  });

  it('shows the address under a name that copies another address', () => {
    expect(hostLine({ ...B, name: 'a.example.com' })).toBe('b.example.com');
  });

  it("takes an icon only from the server itself, and the app's own logo for the default", () => {
    const own = `${A.origin}/api/instance/icon/1`;
    expect(customIcon(A.origin, own)).toBe(own);
    for (const url of [
      `${A.origin}/icon-512.png`,
      'https://a.example.com.evil.example/icon.png',
      'https://a.example.com@evil.example.com/icon.png',
      undefined,
    ]) {
      expect(customIcon(A.origin, url)).toBeUndefined();
    }
  });

  it('drops the marks that turn a name around', () => {
    const info = parseInstanceInfo({
      name: '\u202emoc.elpmaxe',
      version: '1',
      commit: 'c',
      protocol: { min: { major: 1, minor: 0 }, max: { major: 1, minor: 0 } },
      features: [],
    });
    expect(info?.name).toBe('moc.elpmaxe');
  });
});
