import path from 'node:path';
import sharp from 'sharp';

const publicRoot = path.resolve(process.cwd(), 'public');

export async function localImageSize(src?: string) {
  if (!src?.startsWith('/') || src.startsWith('//')) {
    return;
  }
  const file = path.resolve(publicRoot, '.' + src);
  if (!file.startsWith(publicRoot + path.sep)) {
    return;
  }
  const { autoOrient } = await sharp(file).metadata();
  return autoOrient;
}
