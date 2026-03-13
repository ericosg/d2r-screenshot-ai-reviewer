import sharp from 'sharp';
import fs from 'fs';
import path from 'path';

/**
 * Converts a PNG to JPEG at 60% quality in-place.
 * Deletes the original PNG and returns the new path.
 */
export async function compressScreenshot(pngPath) {
  const jpgPath = pngPath.replace(/\.png$/i, '.jpg');

  await sharp(pngPath)
    .jpeg({ quality: 60 })
    .toFile(jpgPath);

  fs.unlinkSync(pngPath);
  return jpgPath;
}
