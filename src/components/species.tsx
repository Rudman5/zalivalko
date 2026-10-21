import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';

import { Field, TextButton, useColors } from '@/components/ui';
import type { Species } from '@/data/plants';
import { MIN_SPECIES_QUERY_LENGTH, searchSpecies } from '@/data/species';
import { supabase } from '@/lib/supabase';
import { strings } from '@/strings';

const t = strings.species;

// Wait for a pause in typing before searching.
const SEARCH_DELAY_MS = 250;
const MAX_SUGGESTIONS = 8;

/** The "Powered by Pl@ntNet" credit Pl@ntNet's terms ask for wherever its data is shown. */
export function PlantNetCredit() {
  return <Text style={[styles.credit, { color: useColors().muted }]}>{t.poweredByPlantNet}</Text>;
}

/** "Monstera deliciosa", with its common name below when there is one. */
export function SpeciesName({ species }: { species: Species }) {
  const colors = useColors();
  return (
    <View style={styles.name}>
      <Text style={[styles.scientific, { color: colors.text }]}>{species.scientificName}</Text>
      {species.commonName ? (
        <Text style={[styles.common, { color: colors.muted }]}>{species.commonName}</Text>
      ) : null}
    </View>
  );
}

/**
 * Picks a Plant's Species from Pl@ntNet's species list: the Member enters part of a scientific
 * or common name and taps a suggestion. `query` is what they've typed and not yet picked.
 */
export function SpeciesField({
  species,
  onChangeSpecies,
  query,
  onChangeQuery,
}: {
  species: Species | null;
  onChangeSpecies: (species: Species | null) => void;
  query: string;
  onChangeQuery: (query: string) => void;
}) {
  const colors = useColors();
  const [suggestions, setSuggestions] = useState<Species[]>([]);
  const [state, setState] = useState<'idle' | 'searching' | 'done' | 'failed'>('idle');

  useEffect(() => {
    if (species || query.trim().length < MIN_SPECIES_QUERY_LENGTH) {
      setSuggestions([]);
      setState('idle');
      return;
    }
    // A newer query cancels this one, so slow answers never replace newer ones.
    let cancelled = false;
    setState('searching');
    const timer = setTimeout(async () => {
      try {
        const found = await searchSpecies(supabase, query, MAX_SUGGESTIONS);
        if (cancelled) return;
        setSuggestions(found);
        setState('done');
      } catch {
        if (!cancelled) setState('failed');
      }
    }, SEARCH_DELAY_MS);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [species, query]);

  if (species) {
    return (
      <View style={styles.field}>
        <Text style={[styles.label, { color: colors.muted }]}>{t.label}</Text>
        <View style={[styles.chosen, { borderColor: colors.border, backgroundColor: colors.field }]}>
          <SpeciesName species={species} />
          <TextButton
            title={t.change}
            onPress={() => {
              onChangeQuery(species.scientificName);
              onChangeSpecies(null);
            }}
          />
          <TextButton
            title={t.clear}
            accessibilityLabel={t.clearLabel(species.scientificName)}
            onPress={() => {
              onChangeQuery('');
              onChangeSpecies(null);
            }}
          />
        </View>
      </View>
    );
  }

  const typed = query.trim().length;
  return (
    <View style={styles.field}>
      <Field
        label={t.label}
        placeholder={t.placeholder}
        value={query}
        onChangeText={onChangeQuery}
        autoCapitalize="none"
        autoCorrect={false}
        maxLength={100}
      />
      {typed > 0 && typed < MIN_SPECIES_QUERY_LENGTH ? <Text style={[styles.hint, { color: colors.muted }]}>{t.typeMore}</Text> : null}
      {state === 'searching' && suggestions.length === 0 ? (
        <View style={styles.status} accessibilityLabel={t.searching}>
          <ActivityIndicator color={colors.muted} />
        </View>
      ) : null}
      {state === 'failed' ? <Text style={[styles.hint, { color: colors.muted }]}>{t.searchFailed}</Text> : null}
      {state === 'done' && suggestions.length === 0 ? (
        <Text style={[styles.hint, { color: colors.muted }]} accessibilityLiveRegion="polite">
          {t.noMatches}
        </Text>
      ) : null}
      {suggestions.length > 0 ? (
        <View style={[styles.suggestions, { borderColor: colors.border, backgroundColor: colors.field }]}>
          {suggestions.map((suggestion, i) => (
            <Pressable
              key={suggestion.scientificName}
              accessibilityRole="button"
              onPress={() => {
                onChangeSpecies(suggestion);
                onChangeQuery('');
              }}
              style={({ pressed }) => [
                styles.suggestion,
                i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
                pressed && { backgroundColor: colors.chip },
              ]}>
              <SpeciesName species={suggestion} />
            </Pressable>
          ))}
          <View style={styles.suggestionsCredit}>
            <PlantNetCredit />
          </View>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  field: { gap: 6 },
  label: { fontSize: 14, fontWeight: '600' },
  hint: { fontSize: 14 },
  status: { alignItems: 'flex-start', paddingVertical: 4 },
  chosen: {
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 8,
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 8,
    minHeight: 50,
  },
  name: { flex: 1, minWidth: 160, gap: 2 },
  scientific: { fontSize: 17, fontStyle: 'italic' },
  common: { fontSize: 14 },
  suggestions: { borderWidth: 1, borderRadius: 10, overflow: 'hidden' },
  suggestion: { paddingHorizontal: 14, paddingVertical: 10, minHeight: 48, justifyContent: 'center' },
  suggestionsCredit: { paddingHorizontal: 14, paddingVertical: 8, alignItems: 'flex-end' },
  credit: { fontSize: 12 },
});
