import { Image } from 'expo-image';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useLiveData } from '@/components/live';
import { usePhotoUrls } from '@/components/photos';
import { Chips, describeDueStatus, toAgendaRow, type AgendaRow } from '@/components/plants';
import { PLANTS_AND_ROOMS, useRemembered } from '@/components/remembered';
import { Body, Button, ErrorText, IconButton, TextButton, useColors } from '@/components/ui';
import { useWateringActions, WaterButton } from '@/components/watering';
import { listPlants, type Plant } from '@/data/plants';
import { listRooms, type Room } from '@/data/rooms';
import { useMyHousehold } from '@/households/my-household';
import { today as todayHere } from '@/lib/days';
import { supabase } from '@/lib/supabase';
import { strings } from '@/strings';
import { withPending } from '@/watering-queue/pending';
import { agenda, AGENDA_GROUPS, DEFAULT_WINTER, type AgendaEntry } from '@/watering-rules';

const t = strings.plants;
const ALL = 'all';

/** Every Plant of the Household at a glance, A to Z, with its photo and when it's due. */
export default function PlantsScreen() {
  const colors = useColors();
  const { household } = useMyHousehold();
  const [loaded, setLoaded] = useRemembered<{ plants: Plant[]; rooms: Room[] } | null>(PLANTS_AND_ROOMS, () => null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [roomFilter, setRoomFilter] = useState<string>(ALL);
  const photoUrls = usePhotoUrls((loaded?.plants ?? []).map((p) => p.photoPath));

  const reload = useCallback(async () => {
    try {
      const [plants, rooms] = await Promise.all([listPlants(supabase), listRooms(supabase)]);
      setLoaded({ plants, rooms });
      setLoadFailed(false);
    } catch {
      setLoadFailed(true);
    }
  }, [setLoaded]);

  const { busyPlantId, water, undo, toast } = useWateringActions(reload);
  // Other Members' changes, and Watered taps not sent yet.
  const pending = useLiveData(reload);

  useFocusEffect(
    useCallback(() => {
      reload();
    }, [reload]),
  );

  async function pullToRefresh() {
    setRefreshing(true);
    await reload();
    setRefreshing(false);
  }

  const today = todayHere();
  const winter = household?.winter ?? DEFAULT_WINTER;
  const rooms = loaded?.rooms ?? [];
  const plants = loaded?.plants ?? [];
  // A Room that was deleted since can't stay selected.
  const filter = rooms.some((r) => r.id === roomFilter) ? roomFilter : ALL;
  const roomNames = new Map(rooms.map((r) => [r.id, r.name]));
  const rows = withPending(plants, pending)
    .filter((p) => filter === ALL || p.roomId === filter)
    .map((p) => toAgendaRow(p, roomNames, today, winter));
  const groups = agenda(rows, today, winter);
  // The Agenda's groups say when each is due and which were watered today; shown A to Z here.
  const entries = AGENDA_GROUPS.flatMap((group) =>
    groups[group].map((entry) => ({ entry, watered: group === 'wateredToday' })),
  ).sort((a, b) => a.entry.plant.name.localeCompare(b.entry.plant.name, undefined, { sensitivity: 'base' }));

  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={[styles.fill, { backgroundColor: colors.background }]}>
      <ScrollView
        contentContainerStyle={styles.scroll}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={pullToRefresh} />}>
        <View style={styles.page}>
          <View style={styles.top}>
            <Text accessibilityRole="header" style={[styles.title, { color: colors.text }]}>
              {t.title}
            </Text>
            {rooms.length > 0 ? (
              <IconButton
                icon="add"
                label={t.add}
                onPress={() => router.push({ pathname: '/plants/new', params: { camera: '1' } })}
              />
            ) : null}
          </View>

          {loadFailed && loaded === null ? (
            <View style={styles.message}>
              <ErrorText>{t.loadFailed}</ErrorText>
              <Button title={t.retry} variant="secondary" onPress={reload} />
            </View>
          ) : loaded === null ? null : rooms.length === 0 ? (
            <View style={styles.message}>
              <Body muted>{t.noRooms}</Body>
              <Button title={t.addRooms} onPress={() => router.push('/rooms')} />
            </View>
          ) : (
            <>
              {plants.length === 0 ? (
                <View style={styles.message}>
                  <Body muted>{t.noPlants}</Body>
                  <Button title={t.add} onPress={() => router.push({ pathname: '/plants/new', params: { camera: '1' } })} />
                </View>
              ) : (
                <>
                  <Chips
                    label={t.filterLabel}
                    options={[
                      { value: ALL, label: t.all(plants.length) },
                      ...rooms.map((r) => ({ value: r.id, label: r.name })),
                    ]}
                    selected={filter}
                    onSelect={setRoomFilter}
                  />
                  <View style={styles.grid}>
                    {entries.map(({ entry, watered }) => {
                      const { plant } = entry.plant;
                      return (
                        <PlantTile
                          key={plant.id}
                          entry={entry}
                          watered={watered}
                          busy={busyPlantId === plant.id}
                          photoUrl={plant.photoPath ? photoUrls[plant.photoPath] : null}
                          onWaterPress={() =>
                            watered && plant.lastWatering ? undo(plant.id, plant.lastWatering.id) : water(plant)
                          }
                        />
                      );
                    })}
                  </View>
                </>
              )}
              <View style={styles.manageRooms}>
                <TextButton title={t.manageRooms} onPress={() => router.push('/rooms')} />
              </View>
            </>
          )}
        </View>
      </ScrollView>
      {toast}
    </SafeAreaView>
  );
}

function PlantTile({
  entry,
  watered,
  busy,
  photoUrl,
  onWaterPress,
}: {
  entry: AgendaEntry<AgendaRow>;
  watered: boolean;
  busy: boolean;
  photoUrl: string | null | undefined;
  onWaterPress: () => void;
}) {
  const colors = useColors();
  const { plant, roomName } = entry.plant;
  const { status } = entry;
  const statusColor = status.kind === 'overdue' ? colors.late : status.kind === 'today' ? colors.due : colors.muted;
  return (
    <View style={[styles.tile, { borderColor: colors.border, backgroundColor: colors.field }]}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${plant.name}, ${roomName}, ${describeDueStatus(status)}`}
        onPress={() => router.push({ pathname: '/plants/[id]', params: { id: plant.id } })}
        style={({ pressed }) => pressed && { opacity: 0.6 }}>
        {plant.photoPath && photoUrl === undefined ? (
          // Its photo is on its way: keep its space.
          <View style={[styles.photo, { backgroundColor: colors.chip }]} />
        ) : plant.photoPath && photoUrl ? (
          <Image
            source={{ uri: photoUrl, cacheKey: plant.photoPath }}
            contentFit="cover"
            transition={150}
            style={[styles.photo, { backgroundColor: colors.chip }]}
          />
        ) : (
          <View style={[styles.photo, styles.initial, { backgroundColor: colors.chip }]}>
            <Text style={styles.initialText}>{plant.name.trim().charAt(0).toUpperCase()}</Text>
          </View>
        )}
        <View style={styles.tileText}>
          <Text style={[styles.name, { color: colors.text }]} numberOfLines={1}>
            {plant.name}
          </Text>
          <Text style={[styles.detail, plant.species && styles.species, { color: colors.muted }]} numberOfLines={1}>
            {plant.species?.scientificName ?? roomName}
          </Text>
          <Text style={[styles.detail, { color: statusColor }]} numberOfLines={1}>
            {describeDueStatus(status)}
          </Text>
        </View>
      </Pressable>
      <View style={styles.tileWater}>
        <WaterButton plantName={plant.name} watered={watered} busy={busy} onPress={onWaterPress} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  scroll: { padding: 18, paddingBottom: 32 },
  page: { width: '100%', maxWidth: 1100, alignSelf: 'center', gap: 18 },
  top: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 12 },
  title: { fontSize: 26, fontWeight: '700' },
  message: { gap: 12, maxWidth: 520 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  // Two across on a phone, more on a tablet.
  tile: { flexGrow: 1, flexBasis: 150, maxWidth: 260, borderWidth: 1, borderRadius: 14, overflow: 'hidden' },
  photo: { width: '100%', aspectRatio: 1 },
  initial: { alignItems: 'center', justifyContent: 'center' },
  initialText: { color: '#2F7A4F', fontSize: 40, fontWeight: '700' },
  tileText: { paddingHorizontal: 10, paddingTop: 8, gap: 1 },
  name: { fontSize: 16, fontWeight: '600' },
  detail: { fontSize: 13 },
  species: { fontStyle: 'italic' },
  tileWater: { padding: 10, alignItems: 'flex-start' },
  manageRooms: { alignItems: 'flex-start' },
});
