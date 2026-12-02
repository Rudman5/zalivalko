// Photo files on the device, before upload or Identification. The website uses
// photo-files.web.ts instead, with the same interface.
import { File, Paths } from 'expo-file-system';

/** The bytes of the file at `uri` (a picked or shrunk photo). */
export async function readFileBytes(uri: string): Promise<ArrayBuffer> {
  return new File(uri).arrayBuffer();
}

/** Copies the photo at `url` to the device and returns its address there. */
export async function downloadPhoto(url: string): Promise<string> {
  const unique = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
  const file = await File.downloadFileAsync(url, new File(Paths.cache, `plant-photo-${unique}.jpg`));
  return file.uri;
}
