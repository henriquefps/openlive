// SPDX-License-Identifier: AGPL-3.0-only
import { renderAvatar, squareCrop } from './avatar-image.ts';

// The instance's icon is one square picture. The browser that uploads it also makes the two shapes
// a phone wants (ADR 0069), PNG because an iPhone takes nothing else for certain, and opaque: an
// iPhone paints what is transparent black.

/** An iPhone's: the whole picture; the phone rounds the corners. */
const TOUCH = { side: 192, share: 1 };
/**
 * Android's: it cuts a shape out, never touching the middle 80 %. The picture stays inside that, on
 * its own background colour. 384 pixels of PNG always fit the server's limit of 512 KiB.
 */
const MASKABLE = { side: 384, share: 0.8 };

/** The form PUT /api/admin/identity/icon takes. */
export async function renderInstanceIcon(image: ImageBitmap): Promise<FormData> {
  const form = new FormData();
  form.set('icon', await renderAvatar(image, 1));
  form.set('touch', await onBackground(image, TOUCH));
  form.set('maskable', await onBackground(image, MASKABLE));
  return form;
}

async function onBackground(
  image: ImageBitmap,
  { side, share }: { side: number; share: number },
): Promise<Blob> {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = side;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('no 2d canvas');
  context.imageSmoothingQuality = 'high';
  const { sx, sy, size } = squareCrop(image.width, image.height, 1);

  // The background is the colour in the middle of the top edge: a corner may be rounded off.
  context.drawImage(image, sx + size / 2, sy, 1, 1, 0, 0, 1, 1);
  const [r, g, b, alpha] = context.getImageData(0, 0, 1, 1).data;
  context.fillStyle = alpha === 255 ? `rgb(${r} ${g} ${b})` : '#fff';
  context.fillRect(0, 0, side, side);

  const drawn = side * share;
  const at = (side - drawn) / 2;
  context.drawImage(image, sx, sy, size, size, at, at, drawn, drawn);
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
  if (!blob) throw new Error('canvas encoding failed');
  return blob;
}
