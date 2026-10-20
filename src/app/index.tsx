import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import {
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { PlantPhoto, usePhotoUrls } from '@/components/photos';
import { Chips } from '@/components/plants';
import { Body, Button, ErrorText, TextButton, useColors } from '@/components/ui';
import { listPlants, type Plant } from '@/data/plants';
import { listRooms, type Room } from '@/data/rooms';
import { useMyHousehold } from '@/households/my-household';
import { formatDay, localDay, today as todayHere } from '@/lib/days';
import { supabase } from '@/lib/supabase';
import { strings } from '@/strings';
import {
  addDays,
  agenda,
  DEFAULT_WINTER,
  isInWinter,
  type AgendaEntry,
  type AgendaGroup,
  type AgendaPlant,
} from '@/watering-rules';

const t = strings.agenda;
const ALL = 'all';

// Wide enough for the three Agenda columns (tablets, and phones in landscape).
const COLUMNS_FROM_WIDTH = 720;
const COLUMNS: AgendaGroup[][] = [['overdue', 'today'], ['tomorrow', 'thisWeek'], ['later']];

type AgendaRow = AgendaPlant & { plant: Plant; roomName: string };

// The Household's Winter dates become a setting in a later ticket.
const winter = DEFAULT_WINTER;

function toAgendaRow(plant: Plant, rooms: Map<string, string>, today: string): AgendaRow {
  const intervals = { summer: plant.summerIntervalDays, winter: plant.winterIntervalDays };
  // Every Plant gets a Watering when it's added; one without is treated as due today.
  const lastWateredOn = plant.lastWatering
    ? localDay(new Date(plant.lastWatering.wateredAt))
    : addDays(today, -(isInWinter(today, winter) ? intervals.winter : intervals.summer));
  return { name: plant.name, lastWateredOn, intervals, plant, roomName: rooms.get(plant.roomId) ?? '' };
}

/** The main screen: the Household's Plants grouped by when they're due. */
export default function AgendaScreen() {
  const colors = useColors();
  const { width } = useWindowDimensions();
  const { household } = useMyHousehold();
  const [data, setData] = useState<{ plants: Plant[]; rooms: Room[] } | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [roomFilter, setRoomFilter] = useState<string>(ALL);
  const photoUrls = usePhotoUrls((data?.plants ?? []).map((p) => p.photoPath));

  const reload = useCallback(async () => {
    try {
      const [plants, rooms] = await Promise.all([listPlants(supabase), listRooms(supabase)]);
      setData({ plants, rooms });
      setLoadFailed(false);
    } catch {
      setLoadFailed(true);
    }
  }, []);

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
  const rooms = data?.rooms ?? [];
  // A Room that was deleted since can't stay selected.
  const filter = rooms.some((r) => r.id === roomFilter) ? roomFilter : ALL;
  const roomNames = new Map(rooms.map((r) => [r.id, r.name]));
  const rows = (data?.plants ?? [])
    .filter((p) => filter === ALL || p.roomId === filter)
    .map((p) => toAgendaRow(p, roomNames, today));
  const groups = agenda(rows, today, winter);
  const wide = width >= COLUMNS_FROM_WIDTH;

  function renderGroup(group: AgendaGroup) {
    const entries = groups[group];
    const accent = group === 'overdue' ? colors.late : group === 'today' ? colors.due : colors.text;
    return (
      <View key={group} style={styles.group}>
        <View style={[styles.groupHeader, { borderColor: group === 'overdue' || group === 'today' ? accent : colors.border }]}>
          <Text accessibilityRole="header" style={[styles.groupTitle, { color: accent }]}>
            {t.groups[group]}
          </Text>
          <Text style={[styles.count, { color: colors.muted }]}>{entries.length}</Text>
        </View>
        {entries.length === 0 ? (
          <Text style={[styles.none, { color: colors.muted }]}>{t.nothingHere}</Text>
        ) : (
          entries.map((entry) => (
            <AgendaRowView
              key={entry.plant.plant.id}
              entry={entry}
              photoUrl={entry.plant.plant.photoPath ? photoUrls[entry.plant.plant.photoPath] : null}
            />
          ))
        )}
      </View>
    );
  }

  const season = isInWinter(today, winter) ? t.winterIntervals : t.summerIntervals;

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
                {household?.name ?? strings.appName}
              </Text>
            </View>
            <Text style={[styles.season, { backgroundColor: colors.chip, color: colors.muted }]}>
              {season}
            </Text>
          </View>
          <View style={styles.actions}>
            <TextButton title={strings.household.rooms} onPress={() => router.push('/rooms')} />
            <TextButton title={strings.household.settings} onPress={() => router.push('/settings')} />
          </View>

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
              <Button title={t.addPlant} onPress={() => router.push('/plants/new')} />
              {data.plants.length === 0 ? (
                <Body muted>{t.noPlants}</Body>
              ) : (
                <>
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
    </SafeAreaView>
  );
}

function AgendaRowView({
  entry,
  photoUrl,
}: {
  entry: AgendaEntry<AgendaRow>;
  photoUrl: string | null | undefined;
}) {
  const colors = useColors();
  const { plant, roomName } = entry.plant;
  const days = entry.status.kind === 'upcoming' && entry.status.days > 1 ? entry.status.days : null;
  const tag = days === null ? roomName : `${roomName} · ${t.inDays(days)}`;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${plant.name}, ${tag}`}
      onPress={() => router.push({ pathname: '/plants/[id]', params: { id: plant.id } })}
      style={({ pressed }) => [styles.row, { borderColor: colors.border }, pressed && { opacity: 0.6 }]}>
      <PlantPhoto name={plant.name} photoPath={plant.photoPath} url={photoUrl} />
      <View style={styles.rowText}>
        <Text style={[styles.name, { color: colors.text }]} numberOfLines={1}>
          {plant.name}
        </Text>
        <Text style={[styles.tag, { color: colors.muted }]} numberOfLines={1}>
          {tag}
        </Text>
      </View>
    </Pressable>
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
  season: { fontSize: 12, paddingHorizontal: 10, paddingVertical: 4, borderRadius: 99, overflow: 'hidden' },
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
  rowText: { flex: 1, minWidth: 0 },
  name: { fontSize: 16, fontWeight: '600' },
  tag: { fontSize: 13 },
});
