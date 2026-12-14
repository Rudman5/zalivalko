import { Image } from 'expo-image';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useCareSuggestion, WikipediaCredit } from '@/components/care-suggestion';
import { readPhoto, type PickedPhoto } from '@/components/photos';
import { PlantNetCredit, SpeciesName } from '@/components/species';
import { Body, Button, TextButton, useColors } from '@/components/ui';
import { IdentificationError, identifyPlant, type Candidate } from '@/data/identification';
import type { Species } from '@/data/plants';
import { supabase } from '@/lib/supabase';
import { strings } from '@/strings';
import { speciesCheck } from '@/watering-rules';

const t = strings.identification;

type State =
  | { kind: 'identifying' }
  | { kind: 'done'; candidates: Candidate[] }
  | { kind: 'failed'; offline: boolean };

const percent = (confidence: number) => Math.round(confidence * 100);

/**
 * Identifies the Species in a Plant's photo (a new Plant's, or one saved without its Species)
 * and offers the top 3 candidates. Picking one (on its card, or in See more) calls `onChoose`
 * with its Species; "None of these", or "Not this one" on the chosen one, with null. Failure
 * never blocks saving.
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
  const [viewing, setViewing] = useState<Candidate | null>(null);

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
                onSeeMore={() => setViewing(candidate)}
              />
            ))}
          </View>
          {viewing ? (
            <CandidateSheet
              candidate={viewing}
              onClose={() => setViewing(null)}
              onChoose={() => {
                onChoose(viewing.species);
                setViewing(null);
              }}
              onReject={() => {
                if (chosen?.scientificName === viewing.species.scientificName) onChoose(null);
                setViewing(null);
              }}
            />
          ) : null}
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

/**
 * Species check for a Plant's replacement photo: identifies it and, when the Watering rules
 * say so, asks "This looks like X (84%). Saved as Y." with Change Species and Keep. Shows
 * nothing while identifying; offline or on failure it says the check couldn't be done, with
 * a retry, and never holds up the photo change.
 */
export function SpeciesCheckPanel({
  photo,
  species,
  onChange,
}: {
  photo: PickedPhoto;
  /** The Species the Plant has now; no check without one. */
  species: Species | null;
  onChange: (species: Species) => void;
}) {
  const colors = useColors();
  const [candidates, setCandidates] = useState<Candidate[]>([]);
  const [failed, setFailed] = useState<{ offline: boolean } | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [kept, setKept] = useState(false);
  const checking = species !== null;

  useEffect(() => {
    if (!checking) return;
    // A newer photo cancels this one, so a slow answer never describes the wrong photo.
    let current = true;
    setCandidates([]);
    setFailed(null);
    setKept(false);
    readPhoto(photo)
      .then((bytes) => identifyPlant(supabase, bytes))
      .then(
        (found) => current && setCandidates(found),
        (e: unknown) => current && setFailed({ offline: e instanceof IdentificationError && e.reason === 'offline' }),
      );
    return () => {
      current = false;
    };
  }, [photo.uri, checking, attempt]);

  if (failed && checking && !kept) {
    return (
      <View
        style={[styles.check, { borderColor: colors.border, backgroundColor: colors.chip }]}
        accessibilityLiveRegion="polite">
        <Body muted>{failed.offline ? strings.speciesCheck.offline : strings.speciesCheck.failed}</Body>
        <View style={styles.checkActions}>
          <TextButton title={strings.speciesCheck.retry} onPress={() => setAttempt((a) => a + 1)} />
          <TextButton title={strings.speciesCheck.ok} onPress={() => setKept(true)} />
        </View>
      </View>
    );
  }

  const offer = kept ? null : speciesCheck(species, candidates);
  if (!offer || !species) return null;

  const name = (s: Species) => s.commonName ?? s.scientificName;
  return (
    <View
      style={[styles.check, { borderColor: colors.border, backgroundColor: colors.chip }]}
      accessibilityLiveRegion="polite">
      <Body>{strings.speciesCheck.looksLike(name(offer.species), percent(offer.confidence), name(species))}</Body>
      <View style={styles.checkActions}>
        <TextButton title={strings.speciesCheck.change} onPress={() => onChange(offer.species)} />
        <TextButton title={strings.speciesCheck.keep} onPress={() => setKept(true)} />
      </View>
      <PlantNetCredit />
    </View>
  );
}

function CandidateCard({
  candidate,
  selected,
  onPress,
  onSeeMore,
}: {
  candidate: Candidate;
  selected: boolean;
  onPress: () => void;
  onSeeMore: () => void;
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
        <View style={styles.seeMore}>
          <TextButton title={`${t.seeMore} ›`} accessibilityLabel={t.seeMoreLabel(name)} onPress={onSeeMore} />
        </View>
      </View>
    </Pressable>
  );
}

/**
 * See more about a candidate, to tell whether it's the Plant: every reference photo, its
 * common names and its description (from its Care suggestion), with This is my Plant and
 * Not this one.
 */
function CandidateSheet({
  candidate,
  onClose,
  onChoose,
  onReject,
}: {
  candidate: Candidate;
  onClose: () => void;
  onChoose: () => void;
  onReject: () => void;
}) {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const { species, commonNames, referenceImages } = candidate;
  const { state } = useCareSuggestion(species.scientificName);
  const suggestion = state.kind === 'found' ? state.suggestion : null;
  return (
    <Modal visible transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.sheetArea}>
        <Pressable accessibilityElementsHidden style={styles.dim} onPress={onClose} />
        <View
          style={[styles.sheet, { backgroundColor: colors.background, paddingBottom: 16 + insets.bottom }]}
          accessibilityViewIsModal>
          <View style={[styles.grab, { backgroundColor: colors.border }]} />
          <ScrollView contentContainerStyle={styles.sheetContent}>
            <Text style={[styles.sheetName, { color: colors.text }]} accessibilityRole="header">
              {species.scientificName}
            </Text>
            {commonNames.length > 0 ? <Body muted>{commonNames.join(' · ')}</Body> : null}
            <Text style={[styles.confidence, { color: colors.muted }]}>{t.confidence(percent(candidate.confidence))}</Text>
            {referenceImages.length > 0 ? (
              <View style={styles.gallery}>
                {referenceImages.map((image) => (
                  <View key={image.url} style={styles.galleryItem}>
                    <Image
                      source={{ uri: image.url }}
                      accessible
                      accessibilityLabel={t.referenceAlt(species.scientificName)}
                      contentFit="cover"
                      transition={150}
                      style={[styles.galleryImage, { backgroundColor: colors.chip }]}
                    />
                    {image.author ? (
                      <Text style={[styles.imageCredit, { color: colors.muted }]} numberOfLines={1}>
                        © {image.author}
                      </Text>
                    ) : null}
                  </View>
                ))}
              </View>
            ) : null}
            {state.kind === 'loading' ? (
              <View style={styles.status}>
                <ActivityIndicator color={colors.muted} />
                <Body muted>{t.loadingDescription}</Body>
              </View>
            ) : suggestion?.description ? (
              <View style={styles.sheetDescription}>
                <Body>{suggestion.description}</Body>
                {suggestion.descriptionUrl ? <WikipediaCredit url={suggestion.descriptionUrl} /> : null}
              </View>
            ) : null}
            <PlantNetCredit />
          </ScrollView>
          <View style={styles.sheetButtons}>
            <Button title={t.thisIsIt} onPress={onChoose} />
            <Button title={t.notThisOne} variant="secondary" onPress={onReject} />
          </View>
        </View>
      </View>
    </Modal>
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
  seeMore: { alignItems: 'flex-start', marginTop: -4, marginBottom: -6 },
  sheetArea: { flex: 1, justifyContent: 'flex-end' },
  dim: { ...StyleSheet.absoluteFill, backgroundColor: 'rgba(0,0,0,0.4)' },
  sheet: {
    width: '100%',
    maxWidth: 560,
    maxHeight: '88%',
    alignSelf: 'center',
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    paddingTop: 10,
    paddingHorizontal: 20,
    gap: 12,
  },
  grab: { width: 40, height: 4, borderRadius: 2, alignSelf: 'center' },
  sheetContent: { gap: 10 },
  sheetName: { fontSize: 22, fontWeight: '700', fontStyle: 'italic' },
  gallery: { flexDirection: 'row', gap: 8 },
  galleryItem: { flex: 1, gap: 2 },
  galleryImage: { width: '100%', aspectRatio: 1, borderRadius: 10 },
  sheetDescription: { gap: 4 },
  sheetButtons: { gap: 10 },
  check: { borderWidth: 1, borderRadius: 10, padding: 14, gap: 8 },
  checkActions: { flexDirection: 'row', flexWrap: 'wrap', gap: 16 },
});
