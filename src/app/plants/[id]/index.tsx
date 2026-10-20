import { Image } from 'expo-image';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { Alert, StyleSheet, View } from 'react-native';

import { usePhotoUrls } from '@/components/photos';
import { describeDueStatus, PlantThumb } from '@/components/plants';
import { Body, Button, Card, ErrorText, Heading, Screen, Title } from '@/components/ui';
import { deletePlant, getPlant, PlantError, type Plant } from '@/data/plants';
import { listRooms } from '@/data/rooms';
import { formatDay, localDay, today } from '@/lib/days';
import { supabase } from '@/lib/supabase';
import { strings } from '@/strings';
import { DEFAULT_WINTER, dueDate, dueStatus } from '@/watering-rules';

const t = strings.plant;

/** One Plant: its details and when it's due, with edit and delete. */
export default function PlantScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [loaded, setLoaded] = useState<{ plant: Plant; roomName: string } | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);
  const photoPath = loaded?.plant.photoPath ?? null;
  const photoUrl = usePhotoUrls([photoPath])[photoPath ?? ''] ?? null;

  const load = useCallback(async () => {
    try {
      const [plant, rooms] = await Promise.all([getPlant(supabase, id), listRooms(supabase)]);
      setLoaded({ plant, roomName: rooms.find((r) => r.id === plant.roomId)?.name ?? '' });
      setFailure(null);
    } catch (e) {
      setLoaded(null);
      setFailure(e instanceof PlantError && e.reason === 'plant_not_found' ? t.gone : t.loadFailed);
    }
  }, [id]);

  // Show edits made on the edit screen, or by other Members, when coming back.
  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  function confirmDelete(plant: Plant) {
    Alert.alert(t.confirmDeleteTitle(plant.name), t.confirmDeleteBody, [
      { text: t.cancel, style: 'cancel' },
      { text: t.delete, style: 'destructive', onPress: () => remove(plant) },
    ]);
  }

  async function remove(plant: Plant) {
    setDeleting(true);
    try {
      await deletePlant(supabase, plant.id);
      router.back();
    } catch (e) {
      setDeleting(false);
      // Already deleted by someone else: the Member got what they wanted.
      if (e instanceof PlantError && e.reason === 'plant_not_found') return router.back();
      Alert.alert(strings.householdErrors.network);
    }
  }

  if (failure) {
    return (
      <Screen>
        <ErrorText>{failure}</ErrorText>
        {failure === t.loadFailed ? <Button title={t.retry} variant="secondary" onPress={load} /> : null}
        <Button title={t.back} variant="secondary" onPress={() => router.back()} />
      </Screen>
    );
  }
  if (!loaded) return <Screen>{null}</Screen>;

  const { plant, roomName } = loaded;
  const lastWateredOn = plant.lastWatering ? localDay(new Date(plant.lastWatering.wateredAt)) : null;
  const due = lastWateredOn
    ? dueDate(
        lastWateredOn,
        { summer: plant.summerIntervalDays, winter: plant.winterIntervalDays },
        DEFAULT_WINTER,
      )
    : null;

  return (
    <Screen>
      {photoPath && photoUrl ? (
        <Image
          source={{ uri: photoUrl, cacheKey: photoPath }}
          accessible
          accessibilityLabel={strings.photo.alt(plant.name)}
          contentFit="cover"
          transition={150}
          style={styles.photo}
        />
      ) : null}
      <View style={styles.hero}>
        {photoPath && photoUrl ? null : <PlantThumb name={plant.name} size={88} />}
        <View style={styles.heroText}>
          <Title>{plant.name}</Title>
          {due ? <Body muted>{describeDueStatus(dueStatus(due, today()))}</Body> : null}
        </View>
      </View>
      {plant.description ? <Body>{plant.description}</Body> : null}
      <Card>
        <Heading>{t.room}</Heading>
        <Body>{roomName}</Body>
        {due ? (
          <>
            <Heading>{t.dueDate}</Heading>
            <Body>{formatDay(due)}</Body>
          </>
        ) : null}
        {lastWateredOn ? (
          <>
            <Heading>{t.lastWatered}</Heading>
            <Body>{formatDay(lastWateredOn)}</Body>
          </>
        ) : null}
        <Heading>{t.interval}</Heading>
        <Body>{t.intervals(plant.summerIntervalDays, plant.winterIntervalDays)}</Body>
      </Card>
      <Button
        title={t.edit}
        onPress={() => router.push({ pathname: '/plants/[id]/edit', params: { id: plant.id } })}
      />
      <Button title={t.delete} variant="danger" busy={deleting} onPress={() => confirmDelete(plant)} />
      <Button title={t.back} variant="secondary" onPress={() => router.back()} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  photo: { width: '100%', maxWidth: 420, aspectRatio: 1, alignSelf: 'center', borderRadius: 16 },
  hero: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  heroText: { flex: 1, gap: 4 },
});
