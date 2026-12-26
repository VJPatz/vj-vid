// Inspect a bounded header before allowing the browser to decode a large raster.
// The browser's decoder remains responsible for validating the full file.
export async function validateImage(file) {
  if (!file?.size || file.size > 20 * 1024 * 1024) throw Error('Choose images up to 20 MiB each.');
  const data = new DataView(await file.slice(0, 256 * 1024).arrayBuffer());
  let w, h;
  if (
    data.byteLength >= 24 &&
    file.type === 'image/png' &&
    data.getUint32(0) === 0x89504e47 &&
    data.getUint32(4) === 0x0d0a1a0a &&
    data.getUint32(12) === 0x49484452
  ) {
    w = data.getUint32(16);
    h = data.getUint32(20);
    for (let i = 8; i + 8 <= data.byteLength; i += 12 + data.getUint32(i)) {
      const chunk = data.getUint32(i + 4);
      if (chunk === 0x6163544c) throw Error('Choose a still PNG.');
      if (chunk === 0x49444154) break;
    }
  } else if (
    data.byteLength >= 30 &&
    file.type === 'image/webp' &&
    data.getUint32(0) === 0x52494646 &&
    data.getUint32(8) === 0x57454250
  ) {
    switch (data.getUint32(12)) {
      case 0x56503820: // VP8
        w = data.getUint16(26, true) & 16383;
        h = data.getUint16(28, true) & 16383;
        break;
      case 0x5650384c: {
        // VP8L
        const packed = data.getUint32(21, true);
        w = 1 + (packed & 16383);
        h = 1 + ((packed >>> 14) & 16383);
        break;
      }
      case 0x56503858: // VP8X
        if (data.getUint8(20) & 2) throw Error('Choose a still WebP.');
        w = 1 + (data.getUint32(23, true) >>> 8);
        h = 1 + (data.getUint32(26, true) >>> 8);
        break;
    }
  } else if (data.byteLength >= 12 && file.type === 'image/jpeg' && data.getUint16(0) === 0xffd8) {
    let i = 2;
    while (i + 9 <= data.byteLength && data.getUint8(i) === 255) {
      const marker = data.getUint8(i + 1);
      if (marker === 255) {
        i++;
        continue;
      }
      const length = data.getUint16(i + 2);
      if (length < 2 || marker === 0xda || marker === 0xd9) break;
      if ([0xc0, 0xc1, 0xc2].includes(marker)) {
        w = data.getUint16(i + 7);
        h = data.getUint16(i + 5);
        break;
      }
      i += 2 + length;
    }
  }
  if (!w || !h) throw Error('Cannot read image dimensions. Try a still JPG, PNG or WebP.');
  if (w * h > 16_000_000 || Math.max(w, h) > 8192)
    throw Error('Resize the image to 16 megapixels or less, up to 8192 pixels per side.');
}

export async function readSquare(file, size = 512) {
  await validateImage(file);
  const bitmap = await createImageBitmap(file);
  try {
    const ctx = new OffscreenCanvas(size, size).getContext('2d', { alpha: false });
    const side = Math.min(bitmap.width, bitmap.height);
    ctx.drawImage(
      bitmap,
      (bitmap.width - side) / 2,
      (bitmap.height - side) / 2,
      side,
      side,
      0,
      0,
      size,
      size,
    );
    return ctx.getImageData(0, 0, size, size);
  } finally {
    bitmap.close();
  }
}
export function resize(image, size) {
  if (image.width === size) return image;
  const ctx = new OffscreenCanvas(image.width, image.height).getContext('2d');
  ctx.putImageData(image, 0, 0);
  const dst = new OffscreenCanvas(size, size).getContext('2d');
  dst.drawImage(ctx.canvas, 0, 0, size, size);
  return dst.getImageData(0, 0, size, size);
}
