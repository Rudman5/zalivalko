import { Image } from 'expo-image';
import { useEffect, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { CareSuggestionPanel, useCareSuggestion, WikipediaCredit } from '@/components/care-suggestion';
import { DateField } from '@/components/date-field';
import { SpeciesField } from '@/components/species';
import { accent, Body, Button, ErrorText, Field, Row, useColors } from '@/components/ui';
import { PlantError, type Plant, type PlantDetails, type Species } from '@/data/plants';
import type { Room } from '@/data/rooms';
import { dayHere, formatDay, today } from '@/lib/days';
import { strings } from '@/strings';
import { addDays, daysBetween, intervalInForce, type AgendaPlant, type DueStatus, type Winter } from '@/watering-rules';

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

/** A Plant as the Watering rules' Agenda needs it, with its Room's name. */
export type AgendaRow = AgendaPlant & { plant: Plant; roomName: string };

export function toAgendaRow(plant: Plant, rooms: Map<string, string>, today: string, winter: Winter): AgendaRow {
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

/** The due status as a small coloured pill: red when overdue, amber when due today. */
export function DueBadge({ status }: { status: DueStatus }) {
  const colors = useColors();
  const color = status.kind === 'overdue' ? colors.late : status.kind === 'today' ? colors.due : colors.muted;
  return (
    <View style={[styles.badge, { backgroundColor: colors.chip }]}>
      <Text style={[styles.badgeText, { color }]}>{describeDueStatus(status)}</Text>
    </View>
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
const MAX_DAYS_AGO = 365;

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
  // A new Plant's Watering intervals start empty: set by the Member, or by a Care suggestion.
  const [summer, setSummer] = useState(initial.intervals?.summer.toString() ?? '');
  const [winter, setWinter] = useState(initial.intervals?.winter.toString() ?? '');
  const [lastWateredOn, setLastWateredOn] = useState(today);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [nameMissing, setNameMissing] = useState(false);
  const [intervalsInvalid, setIntervalsInvalid] = useState({ summer: false, winter: false });
  // Bumped when a suggested Name is used, to flash the Name field.
  const [nameFlash, setNameFlash] = useState(0);
  const care = useCareSuggestionFields({
    species,
    initialSpecies: initial.species ?? null,
    initialDescription: { text: initial.description ?? '', sourceUrl: initial.descriptionSourceUrl ?? null },
    fields: { description, summer, winter },
    setFields: ({ description: d, summer: s, winter: w }) => {
      if (d !== undefined) setDescription(d);
      if (s !== undefined) setSummer(s);
      if (w !== undefined) setWinter(w);
    },
  });

  const descriptionSource = care.descriptionSource(description);

  async function save() {
    const trimmed = name.trim();
    const summerDays = parseDays(summer);
    const winterDays = parseDays(winter);
    if (!roomId) return setError(f.roomRequired);
    if (trimmed.length < 1 || trimmed.length > 60) {
      setNameMissing(true);
      return setError(f.nameRequired);
    }
    // Typed but not in Pl@ntNet's list: kept as typed.
    const typed = speciesQuery.trim();
    const savedSpecies = species ?? (typed ? { scientificName: typed, commonName: null } : null);
    if (summerDays === null || winterDays === null) {
      setIntervalsInvalid({ summer: summerDays === null, winter: winterDays === null });
      return setError(f.intervalInvalid);
    }
    setSaving(true);
    setError(null);
    try {
      await onSave(
        {
          roomId,
          name: trimmed,
          species: savedSpecies,
          description: description.trim(),
          descriptionSourceUrl: care.descriptionSource(description),
          intervals: { summer: summerDays, winter: winterDays },
        },
        daysBetween(lastWateredOn, today()),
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
      <View style={styles.field}>
        <Field
          label={f.nameLabel}
          value={name}
          onChangeText={(text) => {
            setName(text);
            setNameMissing(false);
          }}
          autoCapitalize="sentences"
          maxLength={60}
          invalid={nameMissing}
          flashKey={nameFlash}
        />
        <NameSuggestions
          species={species}
          onUse={(suggested) => {
            setName(suggested);
            setNameMissing(false);
            setNameFlash((n) => n + 1);
          }}
        />
      </View>
      <SpeciesField
        species={species}
        onChangeSpecies={setSpecies}
        query={speciesQuery}
        onChangeQuery={setSpeciesQuery}
      />
      <CareSuggestionPanel {...care.panel} />
      <Field
        label={f.descriptionLabel}
        value={description}
        onChangeText={setDescription}
        style={styles.description}
        textAlignVertical="top"
        multiline
        maxLength={2000}
      />
      {descriptionSource ? <WikipediaCredit url={descriptionSource} /> : null}
      <Row>
        <View style={styles.half}>
          <Field
            label={f.summerLabel}
            value={summer}
            onChangeText={(text) => {
              setSummer(text);
              setIntervalsInvalid((i) => ({ ...i, summer: false }));
            }}
            keyboardType="number-pad"
            maxLength={3}
            invalid={intervalsInvalid.summer}
          />
        </View>
        <View style={styles.half}>
          <Field
            label={f.winterLabel}
            value={winter}
            onChangeText={(text) => {
              setWinter(text);
              setIntervalsInvalid((i) => ({ ...i, winter: false }));
            }}
            keyboardType="number-pad"
            maxLength={3}
            invalid={intervalsInvalid.winter}
          />
        </View>
      </Row>
      {askLastWatered ? (
        <DateField
          label={f.lastWatered}
          value={lastWateredOn}
          min={addDays(today(), -MAX_DAYS_AGO)}
          max={today()}
          onChange={setLastWateredOn}
          words={f.daysAgo(daysBetween(lastWateredOn, today()))}
          date={formatDay(lastWateredOn)}
        />
      ) : null}
      {error ? <ErrorText>{error}</ErrorText> : null}
      <Button title={saveTitle} busy={saving} onPress={save} />
      <Button title={f.cancel} variant="secondary" onPress={onCancel} />
    </>
  );
}

/**
 * The chosen Species' common and scientific names, to tap to use as the Plant's Name. Gone
 * once one is used, until another Species is chosen.
 */
function NameSuggestions({ species, onUse }: { species: Species | null; onUse: (name: string) => void }) {
  const colors = useColors();
  const [usedFor, setUsedFor] = useState<string | null>(null);
  const names = [species?.commonName, species?.scientificName].filter(
    (n): n is string => !!n && n.length <= 60,
  );
  if (names.length === 0 || usedFor === species?.scientificName) return null;
  return (
    <View style={styles.suggestions}>
      {names.map((suggested) => (
        <Pressable
          key={suggested}
          accessibilityRole="button"
          accessibilityLabel={f.useNameLabel(suggested)}
          onPress={() => {
            setUsedFor(species?.scientificName ?? null);
            onUse(suggested);
          }}
          style={({ pressed }) => [styles.suggestion, { backgroundColor: colors.chip }, pressed && { opacity: 0.6 }]}>
          <Text style={[styles.suggestionText, { color: accent }]} numberOfLines={1}>
            {f.useName(suggested)}
          </Text>
        </Pressable>
      ))}
    </View>
  );
}

type CareFields = { description: string; summer: string; winter: string };

/**
 * Offers the Care suggestion for a Species the Member picks in the form. Fields still empty
 * (the Watering intervals when both are) are filled in from it; anything else changes
 * only when the Member taps "Use suggestion". Ignoring it puts back what it filled in, unless
 * the Member has edited it since. Editing a Plant doesn't re-offer its saved Species.
 */
function useCareSuggestionFields({
  species,
  initialSpecies,
  initialDescription,
  fields,
  setFields,
}: {
  species: Species | null;
  initialSpecies: Species | null;
  /** The saved description, and the page it comes from, if any. */
  initialDescription: { text: string; sourceUrl: string | null };
  fields: CareFields;
  setFields: (fields: Partial<CareFields>) => void;
}) {
  const name = species && species.scientificName !== initialSpecies?.scientificName ? species.scientificName : null;
  const { state, retry } = useCareSuggestion(name);
  const [dismissedFor, setDismissedFor] = useState<string | null>(null);
  // What each field held before the suggestion filled it in, and what it filled in.
  const [filled, setFilled] = useState<Partial<Record<keyof CareFields, { before: string; value: string }>>>({});
  const latest = useRef(fields);
  latest.current = fields;
  // Each suggested description seen in this form, with the page it comes from.
  const [sources, setSources] = useState<{ text: string; url: string }[]>([]);

  const suggested: Partial<CareFields> = {};
  if (state.kind === 'found') {
    const s = state.suggestion;
    if (s.description) suggested.description = s.description;
    if (s.summerIntervalDays !== null && s.winterIntervalDays !== null) {
      suggested.summer = String(s.summerIntervalDays);
      suggested.winter = String(s.winterIntervalDays);
    }
  }

  useEffect(() => {
    if (state.kind !== 'found') return;
    const { description, descriptionUrl } = state.suggestion;
    if (description && descriptionUrl) setSources((known) => [...known, { text: description, url: descriptionUrl }]);
    const current = latest.current;
    // A field the suggestion for an earlier Species filled in counts as empty.
    const untouched = (key: keyof CareFields) => filled[key]?.value === current[key];
    const fill: Partial<CareFields> = {};
    const record: typeof filled = {};
    if (suggested.description && (current.description.trim() === '' || untouched('description'))) {
      fill.description = suggested.description;
      record.description = { before: filled.description?.before ?? current.description, value: suggested.description };
    }
    const intervalsEmpty = current.summer.trim() === '' && current.winter.trim() === '';
    if (suggested.summer && suggested.winter && (intervalsEmpty || (untouched('summer') && untouched('winter')))) {
      fill.summer = suggested.summer;
      fill.winter = suggested.winter;
      record.summer = { before: filled.summer?.before ?? current.summer, value: suggested.summer };
      record.winter = { before: filled.winter?.before ?? current.winter, value: suggested.winter };
    }
    setFields(fill);
    setFilled(record);
    // Only when a new suggestion arrives, not on every keystroke.
  }, [state]);

  const keys = Object.keys(suggested) as (keyof CareFields)[];
  /** Where a description comes from: a suggestion's page while it is that suggestion's text. */
  const descriptionSource = (description: string): string | null => {
    const text = description.trim();
    if (!text) return null;
    const suggestedText = sources.find((s) => s.text === text);
    if (suggestedText) return suggestedText.url;
    return text === initialDescription.text ? initialDescription.sourceUrl : null;
  };
  const panel = {
    state: name && dismissedFor !== name ? state : ({ kind: 'idle' } as const),
    filledIn: keys.some((key) => filled[key]?.value === fields[key]),
    canUse: keys.some((key) => suggested[key] !== fields[key]),
    onUse: () => {
      setFields(suggested);
      // Accepted: Ignore no longer puts anything back.
      setFilled({});
    },
    onIgnore: () => {
      const restore: Partial<CareFields> = {};
      for (const key of Object.keys(filled) as (keyof CareFields)[]) {
        if (filled[key]!.value === fields[key]) restore[key] = filled[key]!.before;
      }
      setFields(restore);
      setFilled({});
      setDismissedFor(name);
    },
    onRetry: retry,
  };
  return { panel, descriptionSource };
}

const styles = StyleSheet.create({
  thumb: { alignItems: 'center', justifyContent: 'center' },
  chips: { gap: 8, paddingVertical: 2 },
  chip: { borderWidth: 1, borderRadius: 99, paddingHorizontal: 12, paddingVertical: 7, minHeight: 36, justifyContent: 'center' },
  field: { gap: 6 },
  half: { flex: 1, minWidth: 140 },
  description: { minHeight: 140 },
  badge: { borderRadius: 99, paddingHorizontal: 10, paddingVertical: 3 },
  badgeText: { fontSize: 13, fontWeight: '600' },
  suggestions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  suggestion: { borderRadius: 99, paddingHorizontal: 12, paddingVertical: 7, maxWidth: '100%' },
  suggestionText: { fontSize: 14, fontWeight: '600' },
});
