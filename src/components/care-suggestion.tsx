import { useEffect, useState } from 'react';
import { ActivityIndicator, Linking, StyleSheet, Text, View } from 'react-native';

import { Body, ErrorText, TextButton, useColors } from '@/components/ui';
import { CareSuggestionError, getCareSuggestion, type CareSuggestion } from '@/data/care-suggestions';
import { supabase } from '@/lib/supabase';
import { strings } from '@/strings';

const t = strings.careSuggestion;

export type CareSuggestionState =
  | { kind: 'idle' }
  | { kind: 'loading' }
  | { kind: 'failed'; offline: boolean }
  | { kind: 'none' }
  | { kind: 'found'; suggestion: CareSuggestion };

/**
 * Fetches the Care suggestion for `scientificName` whenever it changes to a Species, and
 * forgets it when it changes again. Null means nothing to fetch.
 */
export function useCareSuggestion(scientificName: string | null): {
  state: CareSuggestionState;
  retry: () => void;
} {
  const [state, setState] = useState<CareSuggestionState>({ kind: 'idle' });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!scientificName) {
      setState({ kind: 'idle' });
      return;
    }
    // A newer Species cancels this one, so a slow answer never shows for the wrong Species.
    let cancelled = false;
    setState({ kind: 'loading' });
    getCareSuggestion(supabase, scientificName).then(
      (suggestion) => {
        if (!cancelled) setState(suggestion ? { kind: 'found', suggestion } : { kind: 'none' });
      },
      (e: unknown) => {
        const offline = e instanceof CareSuggestionError && e.reason === 'offline';
        if (!cancelled) setState({ kind: 'failed', offline });
      },
    );
    return () => {
      cancelled = true;
    };
  }, [scientificName, attempt]);

  return { state, retry: () => setAttempt((a) => a + 1) };
}

/** "Description from Wikipedia (CC BY-SA 4.0)", opening the page it comes from. */
export function WikipediaCredit({ url }: { url: string }) {
  const colors = useColors();
  return (
    <Text
      accessibilityRole="link"
      onPress={() => Linking.openURL(url).catch(() => {})}
      style={[styles.credit, { color: colors.muted }]}>
      {t.wikipediaCredit}
    </Text>
  );
}

/**
 * The Care suggestion for the Species just chosen, while the Member decides. `filledIn` says
 * which fields were filled in from it because they were empty; `canUse` whether accepting
 * would change anything else.
 */
export function CareSuggestionPanel({
  state,
  filledIn,
  canUse,
  onUse,
  onIgnore,
  onRetry,
}: {
  state: CareSuggestionState;
  filledIn: boolean;
  canUse: boolean;
  onUse: () => void;
  onIgnore: () => void;
  onRetry: () => void;
}) {
  const colors = useColors();
  if (state.kind === 'idle') return null;

  return (
    <View
      style={[styles.panel, { borderColor: colors.border, backgroundColor: colors.chip }]}
      accessibilityLiveRegion="polite">
      <Text style={[styles.title, { color: colors.text }]} accessibilityRole="header">
        {t.title}
      </Text>
      {state.kind === 'loading' ? (
        <View style={styles.loading} accessibilityLabel={t.loading}>
          <ActivityIndicator color={colors.muted} />
          <Body muted>{t.loading}</Body>
        </View>
      ) : null}
      {state.kind === 'failed' ? (
        <>
          <ErrorText>{state.offline ? t.offline : t.failed}</ErrorText>
          <View style={styles.actions}>
            <TextButton title={t.retry} onPress={onRetry} />
            <TextButton title={t.ignore} onPress={onIgnore} />
          </View>
        </>
      ) : null}
      {state.kind === 'none' ? (
        <>
          <Body muted>{t.none}</Body>
          <View style={styles.actions}>
            <TextButton title={t.ok} onPress={onIgnore} />
          </View>
        </>
      ) : null}
      {state.kind === 'found' ? (
        <>
          {state.suggestion.summerIntervalDays !== null && state.suggestion.winterIntervalDays !== null ? (
            <Body>{t.intervals(state.suggestion.summerIntervalDays, state.suggestion.winterIntervalDays)}</Body>
          ) : (
            <Body muted>{t.noIntervals}</Body>
          )}
          {state.suggestion.description ? (
            <View style={styles.description}>
              <Body muted>{state.suggestion.description}</Body>
              {state.suggestion.descriptionUrl ? <WikipediaCredit url={state.suggestion.descriptionUrl} /> : null}
            </View>
          ) : null}
          {filledIn ? <Body muted>{t.filledIn}</Body> : null}
          <View style={styles.actions}>
            {canUse ? <TextButton title={t.use} onPress={onUse} /> : null}
            <TextButton title={canUse || filledIn ? t.ignore : t.ok} onPress={onIgnore} />
          </View>
        </>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  panel: { borderWidth: 1, borderRadius: 10, padding: 14, gap: 8 },
  title: { fontSize: 16, fontWeight: '700' },
  loading: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  description: { gap: 4 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 16 },
  credit: { fontSize: 12, textDecorationLine: 'underline' },
});
