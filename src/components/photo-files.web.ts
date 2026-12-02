// Photo files in the browser: a picked or shrunk photo is a blob: or data: address, and a
// stored photo's short-lived URL can be read directly, so nothing is copied.
import type * as Native from './photo-files';

export const readFileBytes: typeof Native.readFileBytes = async (uri) => {
  const response = await fetch(uri);
  if (!response.ok) throw new Error('photo_unreadable');
  return response.arrayBuffer();
};

export const downloadPhoto: typeof Native.downloadPhoto = async (url) => url;
