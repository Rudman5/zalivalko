import { Image } from 'expo-image';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { SpeciesField } from '@/components/species';
import { Body, Button, ErrorText, Field, Row, TextButton, useColors } from '@/components/ui';
import { PlantError, type PlantDetails, type Species } from '@/data/plants';
import type { Room } from '@/data/rooms';
import { formatDay, today } from '@/lib/days';
import { strings } from '@/strings';
import { addDays, type DueStatus } from '@/watering-rules';

const leaf = '#2F7A4F';

/**
 * A Plant's picture: its photo, round, or a leaf-green badge with its initial when it has
 * none. Give a `cacheKey` (the photo's path) so a fresh signed URL doesn't download it again.
 */
export function PlantThumb({
  name,
  size = 36,
  photo,
}: {
  name: string;
  size?: number;
  photo?: { uri: string; cacheKey?: string } | null;
}) {
  const colors = useColors();
  if (photo) {
    return (
      <Image
        source={photo}
        accessible
        accessibilityLabel={strings.photo.alt(name)}
        contentFit="cover"
        transition={150}
        style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: colors.chip }}
      />
    );
  }
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[
        styles.thumb,
        { width: size, height: size, borderRadius: size / 2, backgroundColor: colors.chip },
      ]}>
      <Text style={{ color: leaf, fontWeight: '700', fontSize: size * 0.42 }}>
        {name.trim().charAt(0).toUpperCase()}
      </Text>
    </View>
  );
}

/** A row of pill buttons, one of which is selected. Scrolls sideways when it doesn't fit. */
export function Chips<T extends string>({
  options,
  selected,
  onSelect,
  label,
}: {
  options: { value: T; label: string }[];
  selected: T | null;
  onSelect: (value: T) => void;
  label: string;
}) {
  const colors = useColors();
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      accessibilityLabel={label}
      contentContainerStyle={styles.chips}>
      {options.map((option) => {
        const isSelected = option.value === selected;
        return (
          <Pressable
            key={option.value}
            accessibilityRole="button"
            accessibilityState={{ selected: isSelected }}
            onPress={() => onSelect(option.value)}
            style={[
              styles.chip,
              { borderColor: isSelected ? colors.text : colors.border },
              { backgroundColor: isSelected ? colors.text : colors.field },
            ]}>
            <Text style={{ color: isSelected ? colors.background : colors.text, fontSize: 14 }}>
              {option.label}
            </Text>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

/** "Overdue by 2 days", "Due today", "Due in 5 days". */
export function describeDueStatus(status: DueStatus): string {
  const t = strings.dueStatus;
  if (status.kind === 'overdue') return t.overdue(status.days);
  if (status.kind === 'today') return t.today;
  return status.days === 1 ? t.tomorrow : t.inDays(status.days);
}

const f = strings.plantForm;

/** What to tell the Member when saving a Plant was refused. */
function messageFor(e: unknown): string {
  if (!(e instanceof PlantError)) return strings.householdErrors.network;
  switch (e.reason) {
    case 'plant_name_invalid':
      return f.nameRequired;
    case 'plant_description_invalid':
      return f.descriptionTooLong;
    case 'watering_interval_invalid':
      return f.intervalInvalid;
    case 'species_invalid':
      return f.speciesInvalid;
    case 'last_watered_in_future':
      return f.lastWateredInFuture;
    case 'room_not_found':
      return f.roomGone;
    case 'plant_not_found':
      return strings.plant.gone;
  }
}

function parseDays(text: string): number | null {
  if (!/^\d{1,3}$/.test(text.trim())) return null;
  const days = Number(text.trim());
  return days >= 1 && days <= 365 ? days : null;
}

// How far back "Last watered?" can go.
const MAX_DAYS_AGO = 60;

/**
 * The Plant's details, for adding (with "Last watered?", in days before today) or editing.
 * Shows the refusal message if `onSave` throws. Pass `species` and `onChangeSpecies` to
 * control the Species from outside (e.g. from Identification).
 */
export function PlantForm({
  rooms,
  initial,
  askLastWatered,
  saveTitle,
  onSave,
  onCancel,
  species: controlledSpecies,
  onChangeSpecies,
}: {
  rooms: Room[];
  initial: Partial<PlantDetails>;
  askLastWatered: boolean;
  saveTitle: string;
  onSave: (details: PlantDetails, lastWateredDaysAgo: number) => Promise<void>;
  onCancel: () => void;
  species?: Species | null;
  onChangeSpecies?: (species: Species | null) => void;
}) {
  const [roomId, setRoomId] = useState<string | null>(initial.roomId ?? rooms[0]?.id ?? null);
  const [name, setName] = useState(initial.name ?? '');
  const [ownSpecies, setOwnSpecies] = useState<Species | null>(initial.species ?? null);
  const species = controlledSpecies !== undefined ? controlledSpecies : ownSpecies;
  const setSpecies = onChangeSpecies ?? setOwnSpecies;
  const [speciesQuery, setSpeciesQuery] = useState('');
  const [description, setDescription] = useState(initial.description ?? '');
  const [summer, setSummer] = useState(initial.summerIntervalDays?.toString() ?? '7');
  const [winter, setWinter] = useState(initial.winterIntervalDays?.toString() ?? '14');
  const [daysAgo, setDaysAgo] = useState(0);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save() {
    const trimmed = name.trim();
    const summerDays = parseDays(summer);
    const winterDays = parseDays(winter);
    if (!roomId) return setError(f.roomRequired);
    if (trimmed.length < 1 || trimmed.length > 60) return setError(f.nameRequired);
    // Typed but not picked from the suggestions.
    if (!species && speciesQuery.trim()) return setError(f.speciesInvalid);
    if (summerDays === null || winterDays === null) return setError(f.intervalInvalid);
    setSaving(true);
    setError(null);
    try {
      await onSave(
        {
          roomId,
          name: trimmed,
          species,
          description: description.trim(),
          summerIntervalDays: summerDays,
          winterIntervalDays: winterDays,
        },
        daysAgo,
      );
    } catch (e) {
      setError(messageFor(e));
      setSaving(false);
    }
  }

  return (
    <>
      <View style={styles.field}>
        <Body muted>{f.room}</Body>
        <Chips
          label={f.room}
          options={rooms.map((r) => ({ value: r.id, label: r.name }))}
          selected={roomId}
          onSelect={setRoomId}
        />
      </View>
      <Field
        label={f.nameLabel}
        placeholder={f.namePlaceholder}
        value={name}
        onChangeText={setName}
        autoCapitalize="sentences"
        maxLength={60}
      />
      <SpeciesField
        species={species}
        onChangeSpecies={setSpecies}
        query={speciesQuery}
        onChangeQuery={setSpeciesQuery}
      />
      <Field
        label={f.descriptionLabel}
        placeholder={f.descriptionPlaceholder}
        value={description}
        onChangeText={setDescription}
        multiline
        maxLength={2000}
      />
      <Row>
        <View style={styles.half}>
          <Field label={f.summerLabel} value={summer} onChangeText={setSummer} keyboardType="number-pad" maxLength={3} />
        </View>
        <View style={styles.half}>
          <Field label={f.winterLabel} value={winter} onChangeText={setWinter} keyboardType="number-pad" maxLength={3} />
        </View>
      </Row>
      {askLastWatered ? (
        <View style={styles.field}>
          <Body muted>{f.lastWatered}</Body>
          <Row>
            <TextButton
              title={`‹ ${f.earlier}`}
              onPress={() => setDaysAgo((d) => Math.min(MAX_DAYS_AGO, d + 1))}
            />
            <View style={styles.lastWatered} accessibilityLiveRegion="polite">
              <Body>{f.daysAgo(daysAgo)}</Body>
              <Body muted>{formatDay(addDays(today(), -daysAgo))}</Body>
            </View>
            {daysAgo > 0 ? (
              <TextButton title={`${f.later} ›`} onPress={() => setDaysAgo((d) => Math.max(0, d - 1))} />
            ) : null}
          </Row>
        </View>
      ) : null}
      {error ? <ErrorText>{error}</ErrorText> : null}
      <Button title={saveTitle} busy={saving} onPress={save} />
      <Button title={f.cancel} variant="secondary" onPress={onCancel} />
    </>
  );
}

const styles = StyleSheet.create({
  thumb: { alignItems: 'center', justifyContent: 'center' },
  chips: { gap: 8, paddingVertical: 2 },
  chip: { borderWidth: 1, borderRadius: 99, paddingHorizontal: 12, paddingVertical: 7, minHeight: 36, justifyContent: 'center' },
  field: { gap: 6 },
  half: { flex: 1, minWidth: 140 },
  lastWatered: { flex: 1, alignItems: 'center' },
});
