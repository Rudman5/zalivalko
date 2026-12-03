// Photo files on the device, before upload or Identification. The website uses
// photo-files.web.ts instead, with the same interface.
import { File, Paths } from 'expo-file-system';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';

import type { Photo } from '@/data/plants';

/** The photo at `uri` (a picked or downloaded one) as a JPEG of at most `maxSide` pixels a side. */
export async function shrinkToJpeg(uri: string, maxSide: number): Promise<Photo> {
  const context = ImageManipulator.manipulate(uri);
  const image = await context.renderAsync();
  if (Math.max(image.width, image.height) > maxSide) {
    context.resize(image.width >= image.height ? { width: maxSide } : { height: maxSide });
  }
  const saved = await (await context.renderAsync()).saveAsync({ format: SaveFormat.JPEG, compress: 0.8 });
  return { bytes: await new File(saved.uri).arrayBuffer(), contentType: 'image/jpeg' };
}

/** Copies the photo at `url` to the device and returns its address there. */
export async function downloadPhoto(url: string): Promise<string> {
  const unique = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
  const file = await File.downloadFileAsync(url, new File(Paths.cache, `plant-photo-${unique}.jpg`));
  return file.uri;
}
