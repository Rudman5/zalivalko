import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { useEffect, useState } from 'react';
import { Linking, Platform, Pressable, StyleSheet, View } from 'react-native';

import { showDialog } from '@/components/dialog';
import { Ionicons } from '@/components/icons';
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

// Signed URLs last an hour (photoUrls); reuse one for most of that, so a photo shows at once on
// every screen and the browser doesn't download it again under a new address.
const URL_REUSE_MS = 45 * 60 * 1000;
const signed = new Map<string, { url: string | null; until: number }>();

function knownUrls(paths: string[]): Record<string, string | null> {
  const now = Date.now();
  const known: Record<string, string | null> = {};
  for (const path of paths) {
    const hit = signed.get(path);
    if (hit && hit.until > now) known[path] = hit.url;
  }
  return known;
}

/**
 * Short-lived URLs for showing photos, by photo path: undefined while still being fetched,
 * null when the photo can't be shown. Refetched when the paths change.
 */
export function usePhotoUrls(paths: (string | null)[]): Record<string, string | null | undefined> {
  const wanted = [...new Set(paths.filter((p): p is string => p !== null))].sort();
  const key = wanted.join('\n');
  const [urls, setUrls] = useState<Record<string, string | null>>(() => knownUrls(wanted));
  useEffect(() => {
    let current = true;
    const all = key ? key.split('\n') : [];
    const known = knownUrls(all);
    setUrls((old) => ({ ...old, ...known }));
    const toSign = all.filter((path) => !(path in known));
    if (toSign.length === 0) return;
    // A photo that can't be shown just falls back to the initial badge.
    photoUrls(supabase, toSign)
      .then((found) => {
        const until = Date.now() + URL_REUSE_MS;
        for (const [path, url] of Object.entries(found)) signed.set(path, { url, until });
        if (current) setUrls((old) => ({ ...old, ...found }));
      })
      .catch(() => {});
    return () => {
      current = false;
    };
  }, [key]);
  return urls;
}

/**
 * A Plant's photo, or its initial badge when it has none (or it can't be loaded). While its
 * address is on its way, an empty circle of the same size holds its place.
 */
export function PlantPhoto({
  name,
  photoPath,
  url,
  size = 36,
}: {
  name: string;
  photoPath: string | null;
  url: string | null | undefined;
  size?: number;
}) {
  const colors = useColors();
  if (photoPath && url === undefined) {
    return <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: colors.chip }} />;
  }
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
  // The saved photo's address is still on its way: keep its space.
  const loading = !picked && currentPhotoPath !== null && currentUrl === undefined;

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
          accessibilityLabel={shown || loading ? t.retake : t.take}
          onPress={() => choose('camera')}
          style={({ pressed }) => [
            styles.tile,
            shown || loading
              ? [styles.tileWithPhoto, { borderColor: colors.border, backgroundColor: colors.chip }]
              : { borderColor: accent, backgroundColor: colors.field },
            pressed && { opacity: 0.6 },
          ]}>
          {loading ? null : shown ? (
            <>
              <Image
                source={picked ? { uri: picked.uri } : { uri: shown, cacheKey: currentPhotoPath ?? undefined }}
                accessible
                accessibilityLabel={name ? t.alt(name) : t.label}
                contentFit="cover"
                transition={150}
                style={styles.tilePhoto}
              />
              {/* Over the photo: tap it to take another. */}
              <View style={styles.overlay}>
                <View style={styles.overlayIcon}>
                  <Ionicons name="camera-outline" size={22} color="#FFFFFF" />
                </View>
              </View>
            </>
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
  tileWithPhoto: { width: 120, height: 120, borderStyle: 'solid', borderWidth: 1 },
  tilePhoto: { width: '100%', height: '100%' },
  overlay: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(0,0,0,0.25)' },
  overlayIcon: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(0,0,0,0.45)',
  },
});
