// SPDX-License-Identifier: AGPL-3.0-only
import { ApiError } from '../errors';
import type { Ctx } from './context';

// A small picture sent as the raw request body (profile photos, the instance's icon). Raster
// formats only, checked against the first bytes, so nothing that can run as a page is stored.

/** The largest picture the API stores. The web sends about 10 to 40 KB. */
export const MAX_IMAGE_BYTES = 512 * 1024;

const ascii = (b: Uint8Array, from: number, to: number) =>
  String.fromCharCode(...b.subarray(from, to));

const TYPES = {
  'image/webp': (b: Uint8Array) => ascii(b, 0, 4) === 'RIFF' && ascii(b, 8, 12) === 'WEBP',
  'image/png': (b: Uint8Array) =>
    [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a].every((v, i) => b[i] === v),
  'image/jpeg': (b: Uint8Array) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff,
} as const;

export type ImageType = keyof typeof TYPES;

const isImageType = (value: string): value is ImageType => Object.hasOwn(TYPES, value);

/** The body as a picture: 413 when too large, 415 when it is not one of the types above. */
export async function imageBody(c: Ctx): Promise<{ type: ImageType; bytes: Uint8Array }> {
  const type = (c.req.header('Content-Type') ?? '').split(';')[0]?.trim().toLowerCase() ?? '';
  if (!isImageType(type)) throw new ApiError(415, 'invalid_message', { path: '' });
  const tooLarge = () => new ApiError(413, 'invalid_message', { path: '', limit: MAX_IMAGE_BYTES });
  const declared = Number(c.req.header('Content-Length') ?? 'NaN');
  if (Number.isFinite(declared) && declared > MAX_IMAGE_BYTES) throw tooLarge();
  const bytes = new Uint8Array(await c.req.arrayBuffer());
  if (bytes.byteLength > MAX_IMAGE_BYTES) throw tooLarge();
  if (bytes.byteLength < 12 || !TYPES[type](bytes)) {
    throw new ApiError(415, 'invalid_message', { path: '' });
  }
  return { type, bytes };
}
