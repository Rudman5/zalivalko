import { File, Paths } from 'expo-file-system';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';
import { useEffect, useState } from 'react';
import { Alert, Linking, StyleSheet, View } from 'react-native';

import { PlantThumb } from '@/components/plants';
import { Body, Row, TextButton } from '@/components/ui';
import { photoUrls, type Photo } from '@/data/plants';
import { supabase } from '@/lib/supabase';
import { strings } from '@/strings';

const t = strings.photo;

/** A photo the Member took or picked, still only on the device. */
export type PickedPhoto = { uri: string };

// Big enough for a tablet screen and for identifying the Species, small enough for mobile data.
const MAX_SIDE = 1600;

const pickerOptions: ImagePicker.ImagePickerOptions = {
  mediaTypes: ['images'],
  allowsEditing: true,
  aspect: [1, 1],
  quality: 0.8,
};

/** Shrinks a picked photo to a JPEG of at most MAX_SIDE pixels a side, ready to upload. */
export async function readPhoto(picked: PickedPhoto): Promise<Photo> {
  const context = ImageManipulator.manipulate(picked.uri);
  const image = await context.renderAsync();
  if (Math.max(image.width, image.height) > MAX_SIDE) {
    context.resize(image.width >= image.height ? { width: MAX_SIDE } : { height: MAX_SIDE });
  }
  const saved = await (await context.renderAsync()).saveAsync({ format: SaveFormat.JPEG, compress: 0.8 });
  return { bytes: await new File(saved.uri).arrayBuffer(), contentType: 'image/jpeg' };
}

/**
 * A Plant's stored photo, copied to the device so it can be read like a picked one (e.g. to
 * identify a Plant saved without its Species). Throws when it can't be fetched.
 */
export async function downloadPlantPhoto(photoPath: string): Promise<PickedPhoto> {
  const url = (await photoUrls(supabase, [photoPath]))[photoPath];
  if (!url) throw new Error('photo_not_found');
  const unique = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
  const file = await File.downloadFileAsync(url, new File(Paths.cache, `plant-photo-${unique}.jpg`));
  return { uri: file.uri };
}

/** Short-lived URLs for showing photos, by photo path. Refetched when the paths change. */
export function usePhotoUrls(paths: (string | null)[]): Record<string, string | null> {
  const wanted = [...new Set(paths.filter((p): p is string => p !== null))].sort();
  const key = wanted.join('\n');
  const [urls, setUrls] = useState<Record<string, string | null>>({});
  useEffect(() => {
    let current = true;
    const toSign = key ? key.split('\n') : [];
    // A photo that can't be shown just falls back to the initial badge.
    photoUrls(supabase, toSign)
      .then((found) => current && setUrls((old) => ({ ...old, ...found })))
      .catch(() => {});
    return () => {
      current = false;
    };
  }, [key]);
  return urls;
}

/** A Plant's photo, or its initial badge when it has none (or it can't be loaded). */
export function PlantPhoto({
  name,
  photoPath,
  url,
  size,
}: {
  name: string;
  photoPath: string | null;
  url: string | null | undefined;
  size?: number;
}) {
  return <PlantThumb name={name} size={size} photo={photoPath && url ? { uri: url, cacheKey: photoPath } : null} />;
}

// Asks for the camera in context: explains why first, and points to Settings once Android
// stops asking.
async function cameraAllowed(): Promise<boolean> {
  const current = await ImagePicker.getCameraPermissionsAsync();
  if (current.granted) return true;
  if (!current.canAskAgain) {
    Alert.alert(t.cameraDeniedTitle, t.cameraDeniedBody, [
      { text: t.ok, style: 'cancel' },
      { text: t.openSettings, onPress: () => Linking.openSettings() },
    ]);
    return false;
  }
  const goAhead = await new Promise<boolean>((resolve) =>
    Alert.alert(
      t.cameraWhyTitle,
      t.cameraWhyBody,
      [
        { text: t.cameraCancel, style: 'cancel', onPress: () => resolve(false) },
        { text: t.cameraContinue, onPress: () => resolve(true) },
      ],
      { cancelable: true, onDismiss: () => resolve(false) },
    ),
  );
  if (!goAhead) return false;
  return (await ImagePicker.requestCameraPermissionsAsync()).granted;
}

/**
 * Lets the Member take a photo or pick one from the gallery for the Plant being added or
 * edited. Shows the new photo if one was picked, else the current one.
 */
export function PhotoField({
  name,
  currentPhotoPath,
  picked,
  onPick,
}: {
  name: string;
  currentPhotoPath: string | null;
  picked: PickedPhoto | null;
  onPick: (photo: PickedPhoto | null) => void;
}) {
  const urls = usePhotoUrls([currentPhotoPath]);

  // Android may stop the app while the camera is open; pick up the photo it took.
  useEffect(() => {
    ImagePicker.getPendingResultAsync()
      .then((result) => {
        if (result && 'assets' in result && !result.canceled && result.assets[0]) {
          onPick({ uri: result.assets[0].uri });
        }
      })
      .catch(() => {});
    // Only once, when the screen opens.
  }, []);

  async function choose(source: 'camera' | 'gallery') {
    try {
      if (source === 'camera' && !(await cameraAllowed())) return;
      const result =
        source === 'camera'
          ? await ImagePicker.launchCameraAsync(pickerOptions)
          : await ImagePicker.launchImageLibraryAsync(pickerOptions);
      if (!result.canceled && result.assets[0]) onPick({ uri: result.assets[0].uri });
    } catch {
      Alert.alert(t.pickFailed);
    }
  }

  return (
    <View style={styles.field}>
      <Body muted>{t.label}</Body>
      <Row>
        {picked ? (
          <PlantThumb name={name || '+'} size={72} photo={{ uri: picked.uri }} />
        ) : (
          <PlantPhoto
            name={name || '+'}
            photoPath={currentPhotoPath}
            url={currentPhotoPath ? urls[currentPhotoPath] : null}
            size={72}
          />
        )}
        <View style={styles.actions}>
          <TextButton title={t.take} onPress={() => choose('camera')} />
          <TextButton title={t.choose} onPress={() => choose('gallery')} />
          {picked ? <TextButton title={t.undo} onPress={() => onPick(null)} /> : null}
        </View>
      </Row>
    </View>
  );
}

const styles = StyleSheet.create({
  field: { gap: 6 },
  actions: { flex: 1, gap: 4, alignItems: 'flex-start' },
});
