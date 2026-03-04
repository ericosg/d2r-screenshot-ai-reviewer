import sharp from 'sharp';
import fs from 'fs';
import path from 'path';

/**
 * Converts a PNG to JPEG at 60% quality in-place.
 * Deletes the original PNG and returns the new filename (with .jpg extension).
 */
export async function compressScreenshot(pngPath) {
  const jpgPath = pngPath.replace(/\.png$/i, '.jpg');

  await sharp(pngPath)
    .jpeg({ quality: 60 })
    .toFile(jpgPath);

  fs.unlinkSync(pngPath);

  const pngSize = '(original deleted)';
  const { size: jpgSize } = fs.statSync(jpgPath);
  console.log(`[compress] ${path.basename(pngPath)} → ${path.basename(jpgPath)} (${(jpgSize / 1024 / 1024).toFixed(1)} MB)`);

  return jpgPath;
}
