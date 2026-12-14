import Ionicons from '@expo/vector-icons/Ionicons';
import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { useEffect, useState } from 'react';
import { Linking, Platform, Pressable, StyleSheet, View } from 'react-native';

import { showDialog } from '@/components/dialog';
import { downloadPhoto, shrinkToJpeg } from '@/components/photo-files';
import { PlantThumb } from '@/components/plants';
import { accent, Body, Row, TextButton, useColors } from '@/components/ui';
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
  return shrinkToJpeg(picked.uri, MAX_SIDE);
}

/**
 * A Plant's stored photo, copied to the device so it can be read like a picked one (e.g. to
 * identify a Plant saved without its Species). Throws when it can't be fetched.
 */
export async function downloadPlantPhoto(photoPath: string): Promise<PickedPhoto> {
  const url = (await photoUrls(supabase, [photoPath]))[photoPath];
  if (!url) throw new Error('photo_not_found');
  return { uri: await downloadPhoto(url) };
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
    showDialog({
      title: t.cameraDeniedTitle,
      message: t.cameraDeniedBody,
      buttons: [
        { text: t.ok, style: 'cancel' },
        { text: t.openSettings, onPress: () => Linking.openSettings() },
      ],
    });
    return false;
  }
  const goAhead = await new Promise<boolean>((resolve) =>
    showDialog({
      title: t.cameraWhyTitle,
      message: t.cameraWhyBody,
      buttons: [
        { text: t.cameraCancel, style: 'cancel', onPress: () => resolve(false) },
        { text: t.cameraContinue, onPress: () => resolve(true) },
      ],
      onDismiss: () => resolve(false),
    }),
  );
  if (!goAhead) return false;
  return (await ImagePicker.requestCameraPermissionsAsync()).granted;
}

/**
 * Lets the Member take a photo (tapping the camera tile) or pick one from the gallery for the
 * Plant being added or edited. Shows the new photo if one was picked, else the current one.
 * `openCamera` opens the camera as soon as the field appears (not on the website, where the
 * camera needs a tap).
 */
export function PhotoField({
  name,
  currentPhotoPath,
  picked,
  onPick,
  openCamera,
}: {
  name: string;
  currentPhotoPath: string | null;
  picked: PickedPhoto | null;
  onPick: (photo: PickedPhoto | null) => void;
  openCamera?: boolean;
}) {
  const colors = useColors();
  const urls = usePhotoUrls([currentPhotoPath]);
  const currentUrl = currentPhotoPath ? urls[currentPhotoPath] : null;
  const shown = picked ? picked.uri : currentUrl;

  useEffect(() => {
    // Android may stop the app while the camera is open; pick up the photo it took.
    ImagePicker.getPendingResultAsync()
      .then((result) => {
        if (result && 'assets' in result && !result.canceled && result.assets[0]) {
          onPick({ uri: result.assets[0].uri });
        } else if (openCamera && Platform.OS !== 'web') {
          choose('camera');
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
      showDialog({ title: t.pickFailed });
    }
  }

  return (
    <View style={styles.field}>
      <Body muted>{t.label}</Body>
      <Row>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t.take}
          onPress={() => choose('camera')}
          style={({ pressed }) => [
            styles.tile,
            shown
              ? { borderColor: colors.border, borderStyle: 'solid' }
              : { borderColor: accent, backgroundColor: colors.field },
            pressed && { opacity: 0.6 },
          ]}>
          {shown ? (
            <Image
              source={picked ? { uri: picked.uri } : { uri: shown, cacheKey: currentPhotoPath ?? undefined }}
              accessible
              accessibilityLabel={name ? t.alt(name) : t.label}
              contentFit="cover"
              style={styles.tilePhoto}
            />
          ) : (
            <Ionicons name="camera-outline" size={34} color={accent} />
          )}
        </Pressable>
        <View style={styles.actions}>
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
  tile: {
    width: 88,
    height: 88,
    borderRadius: 16,
    borderWidth: 2,
    borderStyle: 'dashed',
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  tilePhoto: { width: '100%', height: '100%' },
});
