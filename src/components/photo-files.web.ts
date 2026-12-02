// Photo files in the browser: a picked photo is a blob: address, and a stored photo's
// short-lived URL can be read directly (Storage answers CORS), so nothing is copied.
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';

import type * as Native from './photo-files';

export const shrinkToJpeg: typeof Native.shrinkToJpeg = async (uri, maxSide) => {
  // Bounded while decoding: a full-size iPhone photo can be bigger than Safari lets a canvas be.
  const context = ImageManipulator.manipulate(uri, { maxWidth: maxSide, maxHeight: maxSide });
  try {
    const saved = await (await context.renderAsync()).saveAsync({ format: SaveFormat.JPEG, compress: 0.8 });
    const response = await fetch(saved.uri);
    URL.revokeObjectURL(saved.uri);
    if (!response.ok) throw new Error('photo_unreadable');
    return { bytes: await response.blob(), contentType: 'image/jpeg' };
  } finally {
    context.release();
  }
};

export const downloadPhoto: typeof Native.downloadPhoto = async (url) => url;
