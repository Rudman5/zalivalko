import { Image } from 'expo-image';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';

import { readPhoto, type PickedPhoto } from '@/components/photos';
import { PlantNetCredit, SpeciesName } from '@/components/species';
import { Body, TextButton, useColors } from '@/components/ui';
import { IdentificationError, identifyPlant, type Candidate } from '@/data/identification';
import type { Species } from '@/data/plants';
import { supabase } from '@/lib/supabase';
import { strings } from '@/strings';

const t = strings.identification;

type State =
  | { kind: 'identifying' }
  | { kind: 'done'; candidates: Candidate[] }
  | { kind: 'failed'; offline: boolean };

const percent = (confidence: number) => Math.round(confidence * 100);

/**
 * Identifies the Species in a new Plant's photo and offers the top 3 candidates. Picking one
 * calls `onChoose` with its Species; "None of these" with null. Failure never blocks saving.
 */
export function IdentificationPanel({
  photo,
  chosen,
  onChoose,
}: {
  photo: PickedPhoto;
  chosen: Species | null;
  onChoose: (species: Species | null) => void;
}) {
  const colors = useColors();
  const [state, setState] = useState<State>({ kind: 'identifying' });
  const [attempt, setAttempt] = useState(0);
  const [dismissed, setDismissed] = useState(false);

  useEffect(() => {
    // A newer photo cancels this one, so a slow answer never describes the wrong photo.
    let current = true;
    setState({ kind: 'identifying' });
    setDismissed(false);
    (async () => {
      try {
        const candidates = await identifyPlant(supabase, await readPhoto(photo));
        if (current) setState({ kind: 'done', candidates });
      } catch (e) {
        const offline = e instanceof IdentificationError && e.reason === 'offline';
        if (current) setState({ kind: 'failed', offline });
      }
    })();
    return () => {
      current = false;
    };
  }, [photo.uri, attempt]);

  if (dismissed) return null;

  return (
    <View style={styles.panel} accessibilityLiveRegion="polite">
      <Text style={[styles.heading, { color: colors.text }]} accessibilityRole="header">
        {t.heading}
      </Text>
      {state.kind === 'identifying' ? (
        <View style={styles.status}>
          <ActivityIndicator color={colors.muted} />
          <Body muted>{t.identifying}</Body>
        </View>
      ) : state.kind === 'failed' ? (
        <>
          <Body muted>{state.offline ? t.offline : t.failed}</Body>
          <TextButton title={t.retry} onPress={() => setAttempt((a) => a + 1)} />
        </>
      ) : state.candidates.length === 0 ? (
        <>
          <Body muted>{t.noCandidates}</Body>
          <PlantNetCredit />
        </>
      ) : (
        <>
          <Body muted>{t.pick}</Body>
          <View style={styles.candidates}>
            {state.candidates.map((candidate) => (
              <CandidateCard
                key={candidate.species.scientificName}
                candidate={candidate}
                selected={chosen?.scientificName === candidate.species.scientificName}
                onPress={() => onChoose(candidate.species)}
              />
            ))}
          </View>
          <TextButton
            title={t.noneOfThese}
            onPress={() => {
              onChoose(null);
              setDismissed(true);
            }}
          />
          <PlantNetCredit />
        </>
      )}
    </View>
  );
}

function CandidateCard({
  candidate,
  selected,
  onPress,
}: {
  candidate: Candidate;
  selected: boolean;
  onPress: () => void;
}) {
  const colors = useColors();
  const name = candidate.species.commonName ?? candidate.species.scientificName;
  const image = candidate.referenceImages[0];
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected }}
      accessibilityLabel={t.candidateLabel(name, percent(candidate.confidence))}
      onPress={onPress}
      style={({ pressed }) => [
        styles.card,
        { borderColor: selected ? colors.text : colors.border, backgroundColor: colors.field },
        selected && styles.cardSelected,
        pressed && { backgroundColor: colors.chip },
      ]}>
      {image ? (
        <Image
          source={{ uri: image.url }}
          accessible
          accessibilityLabel={t.referenceAlt(candidate.species.scientificName)}
          contentFit="cover"
          transition={150}
          style={[styles.image, { backgroundColor: colors.chip }]}
        />
      ) : (
        <View style={[styles.image, { backgroundColor: colors.chip }]} />
      )}
      <View style={styles.details}>
        <SpeciesName species={candidate.species} />
        <Text style={[styles.confidence, { color: colors.muted }]}>
          {selected ? `${t.picked} · ` : ''}
          {t.confidence(percent(candidate.confidence))}
        </Text>
        {image?.author ? (
          <Text style={[styles.imageCredit, { color: colors.muted }]} numberOfLines={1}>
            © {image.author}
          </Text>
        ) : null}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  panel: { gap: 8 },
  heading: { fontSize: 17, fontWeight: '600' },
  status: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  // One per row on a phone, side by side on a tablet.
  candidates: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  card: {
    flexGrow: 1,
    flexBasis: 220,
    flexDirection: 'row',
    gap: 12,
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: 10,
    padding: 8,
    minHeight: 72,
  },
  cardSelected: { borderWidth: 2 },
  image: { width: 64, height: 64, borderRadius: 8 },
  details: { flex: 1, gap: 4 },
  confidence: { fontSize: 14 },
  imageCredit: { fontSize: 11 },
});
