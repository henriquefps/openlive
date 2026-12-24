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

export interface Picture {
  type: ImageType;
  bytes: Uint8Array;
}

/** How many of a picture's first bytes `sizeOf` needs. */
export const HEAD_BYTES = 30;

/** `<width>x<height>`, from the header of a PNG or a WebP; undefined for anything else. */
export function sizeOf(type: string, b: Uint8Array): string | undefined {
  if (b.byteLength < HEAD_BYTES) return undefined;
  const view = new DataView(b.buffer, b.byteOffset, b.byteLength);
  if (type === 'image/png') return `${view.getUint32(16)}x${view.getUint32(20)}`;
  if (type !== 'image/webp') return undefined;
  switch (ascii(b, 12, 16)) {
    case 'VP8X': // Two 24-bit numbers, each one less than the side.
      return `${(view.getUint32(23, true) >>> 8) + 1}x${(view.getUint32(26, true) >>> 8) + 1}`;
    case 'VP8L': {
      // Two 14-bit numbers, each one less than the side.
      const bits = view.getUint32(21, true);
      return `${(bits & 0x3fff) + 1}x${((bits >>> 14) & 0x3fff) + 1}`;
    }
    case 'VP8 ':
      return `${view.getUint16(26, true) & 0x3fff}x${view.getUint16(28, true) & 0x3fff}`;
    default:
      return undefined;
  }
}

const tooLarge = () => new ApiError(413, 'invalid_message', { path: '', limit: MAX_IMAGE_BYTES });
const mediaType = (value: string) => value.split(';')[0]?.trim().toLowerCase() ?? '';

function picture(type: string, bytes: Uint8Array): Picture {
  if (bytes.byteLength > MAX_IMAGE_BYTES) throw tooLarge();
  if (!isImageType(type) || bytes.byteLength < 12 || !TYPES[type](bytes)) {
    throw new ApiError(415, 'invalid_message', { path: '' });
  }
  return { type, bytes };
}

/** The body as a picture: 413 when too large, 415 when it is not one of the types above. */
export async function imageBody(c: Ctx): Promise<Picture> {
  const type = mediaType(c.req.header('Content-Type') ?? '');
  if (!isImageType(type)) throw new ApiError(415, 'invalid_message', { path: '' });
  const declared = Number(c.req.header('Content-Length') ?? 'NaN');
  if (Number.isFinite(declared) && declared > MAX_IMAGE_BYTES) throw tooLarge();
  return picture(type, new Uint8Array(await c.req.arrayBuffer()));
}

/** A form with exactly these pictures, each under the rules of `imageBody`. */
export async function imageForm<K extends string>(
  c: Ctx,
  names: readonly K[],
): Promise<Record<K, Picture>> {
  // The pictures, and room for the form around them. A browser always declares the length.
  const declared = Number(c.req.header('Content-Length') ?? 'NaN');
  if (!(declared <= names.length * (MAX_IMAGE_BYTES + 1024))) throw tooLarge();
  const form = await c.req.formData().catch(() => {
    throw new ApiError(400, 'invalid_message', { path: '' });
  });
  const pictures = await Promise.all(
    names.map(async (name) => {
      const file = form.get(name);
      if (!(file instanceof File)) throw new ApiError(400, 'invalid_message', { path: name });
      return [name, picture(mediaType(file.type), new Uint8Array(await file.arrayBuffer()))];
    }),
  );
  return Object.fromEntries(pictures) as Record<K, Picture>;
}
