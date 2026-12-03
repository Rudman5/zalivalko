import { Image } from 'expo-image';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { WikipediaCredit } from '@/components/care-suggestion';
import { showDialog } from '@/components/dialog';
import { useLiveData } from '@/components/live';
import { MutePlant } from '@/components/mutes';
import { usePhotoUrls } from '@/components/photos';
import { describeDueStatus, PlantThumb } from '@/components/plants';
import { PlantNetCredit, SpeciesName } from '@/components/species';
import { Body, Button, Card, ErrorText, Heading, Row, Screen, TextButton, Title } from '@/components/ui';
import { describeWatering, useWateringActions, wateredAgo, wateredByName } from '@/components/watering';
import { deletePlant, getPlant, PlantError, type Plant } from '@/data/plants';
import { listRooms } from '@/data/rooms';
import { listWaterings, type Watering } from '@/data/waterings';
import { useMyHousehold } from '@/households/my-household';
import { dayHere, formatDay, today } from '@/lib/days';
import { supabase } from '@/lib/supabase';
import { strings } from '@/strings';
import { withPending, withPendingHistory } from '@/watering-queue/pending';
import { DEFAULT_WINTER, dueDate, dueStatus } from '@/watering-rules';
import { WithReminders } from '@/web-app/gets-reminders';

const t = strings.plant;

/** One Plant: its details, when it's due and its recent Waterings, with Watered, edit and delete. */
export default function PlantScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { household, members, refresh: refreshHousehold } = useMyHousehold();
  const [loaded, setLoaded] = useState<{ plant: Plant; roomName: string; history: Watering[] } | null>(
    null,
  );
  const [failure, setFailure] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);
  const photoPath = loaded?.plant.photoPath ?? null;
  const photoUrl = usePhotoUrls([photoPath])[photoPath ?? ''] ?? null;

  const load = useCallback(async () => {
    // Members who joined since can have watered: pick up their names.
    refreshHousehold();
    try {
      const [plant, rooms, history] = await Promise.all([
        getPlant(supabase, id),
        listRooms(supabase),
        listWaterings(supabase, id),
      ]);
      setLoaded({ plant, roomName: rooms.find((r) => r.id === plant.roomId)?.name ?? '', history });
      setFailure(null);
    } catch (e) {
      setLoaded(null);
      setFailure(e instanceof PlantError && e.reason === 'plant_not_found' ? t.gone : t.loadFailed);
    }
  }, [id, refreshHousehold]);

  const { busyPlantId, water, undo, toast } = useWateringActions(load);
  // Other Members' changes, and Watered taps not sent yet.
  const pending = useLiveData(load);

  // Show edits made on the edit screen, or by other Members, when coming back.
  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  // Undoing an older Watering is a bigger step than Not watered, so ask first.
  function confirmUndo(plantId: string, watering: Watering) {
    const who = wateredByName(members, watering.memberId);
    const when = wateredAgo(watering);
    showDialog({
      title: t.confirmUndoTitle,
      message: t.confirmUndoBody(who, when),
      buttons: [
        { text: t.cancel, style: 'cancel' },
        { text: t.confirmUndo, style: 'destructive', onPress: () => undo(plantId, watering.id) },
      ],
    });
  }

  function confirmDelete(plant: Plant) {
    showDialog({
      title: t.confirmDeleteTitle(plant.name),
      message: t.confirmDeleteBody,
      buttons: [
        { text: t.cancel, style: 'cancel' },
        { text: t.delete, style: 'destructive', onPress: () => remove(plant) },
      ],
    });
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
      showDialog({ title: strings.householdErrors.network });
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

  const { roomName } = loaded;
  const [plant] = withPending([loaded.plant], pending);
  const history = withPendingHistory(plant.id, loaded.history, pending);
  const notSent = new Set(pending.map((w) => w.id));
  const { lastWatering, previousWatering } = plant;
  // The latest Watering can be undone unless it's the only one.
  const undoable = lastWatering !== null && previousWatering !== null;
  const wateredToday = undoable && dayHere(lastWatering.wateredAt) === today();
  const busy = busyPlantId === plant.id;
  const lastWateredOn = plant.lastWatering ? dayHere(plant.lastWatering.wateredAt) : null;
  const due = lastWateredOn
    ? dueDate(
        lastWateredOn,
        plant.intervals,
        household?.winter ?? DEFAULT_WINTER,
      )
    : null;

  return (
    <View style={styles.fill}>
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
        {plant.description ? (
          <View style={styles.description}>
            <Body>{plant.description}</Body>
            {plant.descriptionSourceUrl ? <WikipediaCredit url={plant.descriptionSourceUrl} /> : null}
          </View>
        ) : null}
        <Card>
          {plant.species ? (
            <>
              <Heading>{t.species}</Heading>
              <SpeciesName species={plant.species} />
              <PlantNetCredit />
            </>
          ) : null}
          <Heading>{t.room}</Heading>
          <Body>{roomName}</Body>
          {due ? (
            <>
              <Heading>{t.dueDate}</Heading>
              <Body>{formatDay(due)}</Body>
            </>
          ) : null}
          {lastWatering && lastWateredOn ? (
            <>
              <Heading>{t.lastWatered}</Heading>
              <Body>{describeWatering(members, lastWatering)}</Body>
              <Body muted>{formatDay(lastWateredOn)}</Body>
            </>
          ) : null}
          <Heading>{t.interval}</Heading>
          <Body>{t.intervals(plant.intervals.summer, plant.intervals.winter)}</Body>
        </Card>
        {wateredToday ? (
          <Button
            title={strings.watering.notWatered}
            variant="secondary"
            busy={busy}
            onPress={() => undo(plant.id, lastWatering.id)}
          />
        ) : (
          <Button title={strings.watering.watered} busy={busy} onPress={() => water(plant)} />
        )}
        <WithReminders>
          <MutePlant plantId={plant.id} plantName={plant.name} />
        </WithReminders>
        {history.length > 0 ? (
          <Card>
            <Heading>{t.history}</Heading>
            {history.map((watering, i) => {
              const who = wateredByName(members, watering.memberId);
              const when = wateredAgo(watering);
              return (
                <Row key={watering.id}>
                  <View style={styles.historyText}>
                    <Body>{who}</Body>
                    <Body muted>
                      {when} · {formatDay(dayHere(watering.wateredAt))}
                    </Body>
                    {notSent.has(watering.id) ? <Body muted>{strings.watering.notSentYet}</Body> : null}
                  </View>
                  {i === 0 && undoable && watering.id === lastWatering.id && !busy ? (
                    <TextButton
                      title={t.undoLatest}
                      accessibilityLabel={t.undoLatestLabel(who, when)}
                      onPress={() => confirmUndo(plant.id, watering)}
                    />
                  ) : null}
                </Row>
              );
            })}
          </Card>
        ) : null}
        {plant.photoPath && !plant.species ? (
          <Button
            title={t.identify}
            variant="secondary"
            onPress={() => router.push({ pathname: '/plants/[id]/edit', params: { id: plant.id, identify: '1' } })}
          />
        ) : null}
        <Button
          title={t.edit}
          onPress={() => router.push({ pathname: '/plants/[id]/edit', params: { id: plant.id } })}
        />
        <Button title={t.delete} variant="danger" busy={deleting} onPress={() => confirmDelete(plant)} />
        <Button title={t.back} variant="secondary" onPress={() => router.back()} />
      </Screen>
      {toast}
    </View>
  );
}

const styles = StyleSheet.create({
  photo: { width: '100%', maxWidth: 420, aspectRatio: 1, alignSelf: 'center', borderRadius: 16 },
  fill: { flex: 1 },
  historyText: { flex: 1, minWidth: 0 },
  hero: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  heroText: { flex: 1, gap: 4 },
  description: { gap: 4 },
});
