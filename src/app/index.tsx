import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import {
  AppState,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useSession } from '@/auth/session';
import { useLiveData } from '@/components/live';
import { PlantPhoto, usePhotoUrls } from '@/components/photos';
import { Chips } from '@/components/plants';
import { AskForReminders } from '@/components/reminders';
import { Body, Button, ErrorText, TextButton, useColors } from '@/components/ui';
import { RoundWaterButton, type StillDuePlant, useWateringActions, WateredAll, wateredByName } from '@/components/watering';
import type { Member } from '@/data/households';
import { listPlants, type Plant } from '@/data/plants';
import { listRooms, type Room } from '@/data/rooms';
import { useMyHousehold } from '@/households/my-household';
import { dayHere, formatDay, today as todayHere } from '@/lib/days';
import { supabase } from '@/lib/supabase';
import { useOpenPlantFromReminder } from '@/notifications/reminders';
import { WATERED_ALL_PARAM } from '@/notifications/web-worker';
import { offlineAgenda, type AgendaData } from '@/offline-agenda/app';
import { strings } from '@/strings';
import { withPending } from '@/watering-queue/pending';
import {
  addDays,
  agenda,
  DEFAULT_WINTER,
  intervalInForce,
  isInWinter,
  type AgendaEntry,
  type AgendaGroup,
  type AgendaPlant,
  type Winter,
} from '@/watering-rules';
import { WithReminders } from '@/web-app/gets-reminders';

const t = strings.agenda;
const ALL = 'all';
/** How often to try loading again while the last known Agenda is shown. */
const RETRY_OFFLINE_MS = 15_000;

// Wide enough for the three Agenda columns (tablets, and phones in landscape).
const COLUMNS_FROM_WIDTH = 720;
const COLUMNS: AgendaGroup[][] = [['overdue', 'today', 'wateredToday'], ['tomorrow', 'thisWeek'], ['later']];

type AgendaRow = AgendaPlant & { plant: Plant; roomName: string };

function toAgendaRow(plant: Plant, rooms: Map<string, string>, today: string, winter: Winter): AgendaRow {
  // Every Plant gets a Watering when it's added; one without is treated as due today.
  const lastWateredOn = plant.lastWatering
    ? dayHere(plant.lastWatering.wateredAt)
    : addDays(today, -intervalInForce(today, plant.intervals, winter));
  const previousWateredOn = plant.previousWatering ? dayHere(plant.previousWatering.wateredAt) : null;
  return {
    name: plant.name,
    lastWateredOn,
    previousWateredOn,
    intervals: plant.intervals,
    plant,
    roomName: rooms.get(plant.roomId) ?? '',
  };
}

/** The main screen: the Household's Plants grouped by when they're due. */
export default function AgendaScreen() {
  const colors = useColors();
  const { width } = useWindowDimensions();
  const { session } = useSession();
  const memberId = session?.user.id ?? null;
  const { household, members: loadedMembers, refresh: refreshHousehold } = useMyHousehold();
  const [loaded, setLoaded] = useState<{ plants: Plant[]; rooms: Room[] } | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  /** What this device last loaded, read when loading fails (e.g. no signal). */
  const [lastKnown, setLastKnown] = useState<AgendaData | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [roomFilter, setRoomFilter] = useState<string>(ALL);
  // Loaded on this visit, else the last known Agenda once loading has failed.
  const data = loaded ?? (loadFailed ? lastKnown : null);
  // Opened without a signal, the Household's Members come from the last known Agenda too, so
  // Waterings (the Member's own queued ones as well) are named rather than "a former Member".
  const members = loadedMembers.length > 0 ? loadedMembers : (lastKnown?.members ?? []);
  const photoUrls = usePhotoUrls((data?.plants ?? []).map((p) => p.photoPath));

  const reload = useCallback(async () => {
    // Members who joined since can have watered: pick up their names. Offline, this is how
    // the Household comes back when the app was opened without a signal.
    refreshHousehold();
    try {
      const [plants, rooms] = await Promise.all([listPlants(supabase), listRooms(supabase)]);
      setLoaded({ plants, rooms });
      setLoadFailed(false);
    } catch {
      if (memberId) setLastKnown(await offlineAgenda.read(memberId).catch(() => null));
      setLoadFailed(true);
    }
  }, [refreshHousehold, memberId]);

  // Keep what was loaded, to show next time there's no signal.
  useEffect(() => {
    if (!loaded || !household || !memberId) return;
    const { plants, rooms } = loaded;
    void offlineAgenda
      .save(memberId, { householdName: household.name, winter: household.winter, members: loadedMembers, plants, rooms })
      .catch(() => {});
  }, [loaded, household, loadedMembers, memberId]);

  // Without a signal, keep trying, and try again when the app comes back to the foreground,
  // so the Agenda reloads (and the note goes) once the connection returns.
  useEffect(() => {
    if (!loadFailed) return;
    const timer = setInterval(() => void reload(), RETRY_OFFLINE_MS);
    const listening = AppState.addEventListener('change', (state) => {
      if (state === 'active') void reload();
    });
    return () => {
      clearInterval(timer);
      listening.remove();
    };
  }, [loadFailed, reload]);

  const { busyPlantId, water, undo, toast } = useWateringActions(reload);
  useOpenPlantFromReminder();
  // Other Members' changes, and Watered taps not sent yet.
  const pending = useLiveData(reload);

  // Pick up Plants added or changed since the screen was last shown.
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
  const winter = household?.winter ?? lastKnown?.winter ?? DEFAULT_WINTER;
  const rooms = data?.rooms ?? [];
  // A Room that was deleted since can't stay selected.
  const filter = rooms.some((r) => r.id === roomFilter) ? roomFilter : ALL;
  const roomNames = new Map(rooms.map((r) => [r.id, r.name]));
  const rows = withPending(data?.plants ?? [], pending)
    .filter((p) => filter === ALL || p.roomId === filter)
    .map((p) => toAgendaRow(p, roomNames, today, winter));
  const groups = agenda(rows, today, winter);
  const digestStillDue = useDigestStillDue({ plants: data?.plants ?? [], pending, roomNames, today, winter });
  const wide = width >= COLUMNS_FROM_WIDTH;

  function renderGroup(group: AgendaGroup) {
    const entries = groups[group];
    // Only there once something has been watered today.
    if (group === 'wateredToday' && entries.length === 0) return null;
    const accent =
      group === 'overdue'
        ? colors.late
        : group === 'today'
          ? colors.due
          : group === 'wateredToday'
            ? colors.water
            : colors.text;
    const underlined = group === 'overdue' || group === 'today' || group === 'wateredToday';
    return (
      <View key={group} style={styles.group}>
        <View style={[styles.groupHeader, { borderColor: underlined ? accent : colors.border }]}>
          <Text accessibilityRole="header" style={[styles.groupTitle, { color: accent }]}>
            {t.groups[group]}
          </Text>
          <Text style={[styles.count, { color: colors.muted }]}>{entries.length}</Text>
        </View>
        {entries.length === 0 ? (
          <Text style={[styles.none, { color: colors.muted }]}>{t.nothingHere}</Text>
        ) : (
          entries.map((entry) => {
            const { plant } = entry.plant;
            const watered = group === 'wateredToday';
            return (
              <AgendaRowView
                key={plant.id}
                entry={entry}
                watered={watered}
                members={members}
                busy={busyPlantId === plant.id}
                photoUrl={plant.photoPath ? photoUrls[plant.photoPath] : null}
                onWaterPress={() =>
                  watered && plant.lastWatering ? undo(plant.id, plant.lastWatering.id) : water(plant)
                }
              />
            );
          })
        )}
      </View>
    );
  }

  const winterInForce = isInWinter(today, winter);

  return (
    <SafeAreaView style={[styles.fill, { backgroundColor: colors.background }]}>
      <ScrollView
        contentContainerStyle={styles.scroll}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={pullToRefresh} />}>
        <View style={styles.page}>
          <View style={styles.top}>
            <View style={styles.titleBlock}>
              <Text style={[styles.date, { color: colors.muted }]}>{formatDay(today)}</Text>
              <Text style={[styles.title, { color: colors.text }]} numberOfLines={2}>
                {household?.name ?? lastKnown?.householdName ?? strings.appName}
              </Text>
            </View>
            <Text style={[styles.intervalsInForce, { backgroundColor: colors.chip, color: colors.muted }]}>
              {winterInForce ? t.winterIntervals : t.summerIntervals}
            </Text>
          </View>
          <View style={styles.actions}>
            <TextButton title={strings.household.rooms} onPress={() => router.push('/rooms')} />
            <TextButton title={strings.household.settings} onPress={() => router.push('/settings')} />
          </View>

          {loadFailed && data !== null ? <Body muted>{t.lastKnown}</Body> : null}

          {loadFailed && data === null ? (
            <View style={styles.message}>
              <ErrorText>{t.loadFailed}</ErrorText>
              <Button title={t.retry} variant="secondary" onPress={reload} />
            </View>
          ) : data === null ? null : rooms.length === 0 ? (
            <View style={styles.message}>
              <Body muted>{t.noRooms}</Body>
              <Button title={t.addRooms} onPress={() => router.push('/rooms')} />
            </View>
          ) : (
            <>
              <WateredAll plants={digestStillDue} onWatered={() => router.setParams({ [WATERED_ALL_PARAM]: undefined })} />
              <Button title={t.addPlant} onPress={() => router.push('/plants/new')} />
              {data.plants.length === 0 ? (
                <Body muted>{t.noPlants}</Body>
              ) : (
                <>
                  <WithReminders>
                    <AskForReminders />
                  </WithReminders>
                  <Chips
                    label={t.filterLabel}
                    options={[
                      { value: ALL, label: t.allRooms },
                      ...rooms.map((r) => ({ value: r.id, label: r.name })),
                    ]}
                    selected={filter}
                    onSelect={setRoomFilter}
                  />
                  {wide ? (
                    <View style={styles.columns}>
                      {COLUMNS.map((column, i) => (
                        <View key={i} style={styles.column}>
                          {column.map(renderGroup)}
                        </View>
                      ))}
                    </View>
                  ) : (
                    COLUMNS.flat().map(renderGroup)
                  )}
                </>
              )}
            </>
          )}
        </View>
      </ScrollView>
      {toast}
    </SafeAreaView>
  );
}

/**
 * The Plants of a tapped digest (the Agenda's address lists them, see web-worker.ts) that are
 * still overdue or due today, in every Room, for Watered all at the top.
 */
function useDigestStillDue({
  plants,
  pending,
  roomNames,
  today,
  winter,
}: {
  plants: Plant[];
  pending: Parameters<typeof withPending>[1];
  roomNames: Map<string, string>;
  today: string;
  winter: Winter;
}): StillDuePlant[] {
  const param = useLocalSearchParams<{ [WATERED_ALL_PARAM]?: string }>()[WATERED_ALL_PARAM];
  if (!param) return [];
  const listed = new Set(param.split(','));
  const rows = withPending(plants, pending)
    .filter((p) => listed.has(p.id))
    .map((p) => toAgendaRow(p, roomNames, today, winter));
  const due = agenda(rows, today, winter);
  return [...due.overdue, ...due.today].map((entry) => ({ id: entry.plant.plant.id, name: entry.plant.plant.name }));
}

/** What an Agenda row says under the Plant's Name, after its Room. */
function rowDetail(entry: AgendaEntry<AgendaRow>, watered: boolean, members: Member[]): string | null {
  const { status } = entry;
  if (watered) {
    const by = t.wateredBy(wateredByName(members, entry.plant.plant.lastWatering?.memberId ?? null));
    return status.kind === 'upcoming' ? `${by} · ${t.nextIn(status.days)}` : by;
  }
  if (status.kind === 'overdue') return t.overdueBy(status.days);
  if (status.kind === 'upcoming' && status.days > 1) return t.inDays(status.days);
  return null;
}

function AgendaRowView({
  entry,
  watered,
  members,
  busy,
  onWaterPress,
  photoUrl,
}: {
  entry: AgendaEntry<AgendaRow>;
  watered: boolean;
  members: Member[];
  busy: boolean;
  onWaterPress: () => void;
  photoUrl: string | null | undefined;
}) {
  const colors = useColors();
  const { plant, roomName } = entry.plant;
  const detail = rowDetail(entry, watered, members);
  const tag = detail === null ? roomName : `${roomName} · ${detail}`;
  return (
    <View style={[styles.row, { borderColor: colors.border }]}>
      <RoundWaterButton plantName={plant.name} watered={watered} busy={busy} onPress={onWaterPress} />
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${plant.name}, ${tag}`}
        onPress={() => router.push({ pathname: '/plants/[id]', params: { id: plant.id } })}
        style={({ pressed }) => [styles.rowLink, pressed && { opacity: 0.6 }]}>
        <PlantPhoto name={plant.name} photoPath={plant.photoPath} url={photoUrl} />
        <View style={styles.rowText}>
          <Text style={[styles.name, { color: watered ? colors.muted : colors.text }]} numberOfLines={1}>
            {plant.name}
          </Text>
          <Text style={[styles.tag, { color: entry.status.kind === 'overdue' ? colors.late : colors.muted }]} numberOfLines={1}>
            {tag}
          </Text>
        </View>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  scroll: { padding: 18, paddingBottom: 32 },
  page: { width: '100%', maxWidth: 1100, alignSelf: 'center', gap: 18 },
  top: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end', gap: 12, flexWrap: 'wrap' },
  titleBlock: { flexShrink: 1 },
  date: { fontSize: 13 },
  title: { fontSize: 26, fontWeight: '700' },
  intervalsInForce: { fontSize: 12, paddingHorizontal: 10, paddingVertical: 4, borderRadius: 99, overflow: 'hidden' },
  actions: { flexDirection: 'row', gap: 16 },
  message: { gap: 12, maxWidth: 520 },
  columns: { flexDirection: 'row', gap: 22, alignItems: 'flex-start' },
  column: { flex: 1, minWidth: 0, gap: 22 },
  group: { gap: 0 },
  groupHeader: { flexDirection: 'row', alignItems: 'baseline', gap: 8, paddingBottom: 6, borderBottomWidth: 2 },
  groupTitle: { fontSize: 15, fontWeight: '600' },
  count: { fontSize: 13, fontWeight: '500' },
  none: { fontSize: 13, paddingVertical: 10 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10, borderBottomWidth: 1, minHeight: 56 },
  rowLink: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: 12 },
  rowText: { flex: 1, minWidth: 0 },
  name: { fontSize: 16, fontWeight: '600' },
  tag: { fontSize: 13 },
});
