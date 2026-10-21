import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';

import { IdentificationPanel, SpeciesCheckPanel } from '@/components/identification';
import { downloadPlantPhoto, PhotoField, readPhoto, type PickedPhoto } from '@/components/photos';
import { PlantForm } from '@/components/plants';
import { Body, Button, ErrorText, Screen, TextButton, Title, useColors } from '@/components/ui';
import { getPlant, PlantError, setPlantPhoto, updatePlant, type Plant, type Species } from '@/data/plants';
import { listRooms, type Room } from '@/data/rooms';
import { supabase } from '@/lib/supabase';
import { strings } from '@/strings';

const t = strings.plantForm;

/**
 * Edits a Plant's details. Choosing another Room moves it there. A new photo of a Plant with
 * a Species runs the Species check; changing the Species offers its Care suggestion. A Plant
 * saved with a photo but no Species can be identified from that photo (`identify=1` starts
 * right away).
 */
export default function EditPlantScreen() {
  const { id, identify } = useLocalSearchParams<{ id: string; identify?: string }>();
  const colors = useColors();
  // Identifying the saved photo: fetching it, then identifying it, or fetching it failed.
  const [saved, setSaved] = useState<
    { kind: 'idle' } | { kind: 'downloading' } | { kind: 'ready'; photo: PickedPhoto } | { kind: 'failed' }
  >({ kind: 'idle' });
  const [loaded, setLoaded] = useState<{ plant: Plant; rooms: Room[] } | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const [photo, setPhoto] = useState<PickedPhoto | null>(null);
  const [species, setSpecies] = useState<Species | null>(null);

  const load = useCallback(async () => {
    try {
      const [plant, rooms] = await Promise.all([getPlant(supabase, id), listRooms(supabase)]);
      setLoaded({ plant, rooms });
      setSpecies(plant.species);
      setFailure(null);
    } catch (e) {
      setFailure(
        e instanceof PlantError && e.reason === 'plant_not_found' ? strings.plant.gone : strings.plant.loadFailed,
      );
    }
  }, [id]);

  useEffect(() => {
    load();
  }, [load]);

  async function identifySavedPhoto(photoPath: string) {
    setSaved({ kind: 'downloading' });
    try {
      setSaved({ kind: 'ready', photo: await downloadPlantPhoto(photoPath) });
    } catch {
      setSaved({ kind: 'failed' });
    }
  }

  const savedPhotoPath = loaded?.plant.photoPath ?? null;
  const canIdentifySaved = savedPhotoPath !== null && loaded?.plant.species === null;
  // Opened from the Plant page's "Identify its Species".
  useEffect(() => {
    if (identify === '1' && canIdentifySaved && savedPhotoPath) identifySavedPhoto(savedPhotoPath);
  }, [identify, canIdentifySaved, savedPhotoPath]);

  return (
    <Screen>
      <Title>{loaded ? t.editTitle(loaded.plant.name) : ''}</Title>
      {failure ? (
        <>
          <ErrorText>{failure}</ErrorText>
          <Button title={strings.plant.retry} variant="secondary" onPress={load} />
          <Button title={strings.plant.back} variant="secondary" onPress={() => router.back()} />
        </>
      ) : loaded === null ? null : (
        <>
          <PhotoField
            name={loaded.plant.name}
            currentPhotoPath={loaded.plant.photoPath}
            picked={photo}
            onPick={setPhoto}
          />
          {photo ? <SpeciesCheckPanel photo={photo} species={species} onChange={setSpecies} /> : null}
          {!photo && canIdentifySaved && savedPhotoPath ? (
            saved.kind === 'ready' ? (
              <IdentificationPanel photo={saved.photo} chosen={species} onChoose={setSpecies} />
            ) : saved.kind === 'downloading' ? (
              <View style={styles.status}>
                <ActivityIndicator color={colors.muted} />
                <Body muted>{strings.identification.downloading}</Body>
              </View>
            ) : (
              <>
                {saved.kind === 'failed' ? <Body muted>{strings.identification.downloadFailed}</Body> : null}
                <TextButton
                  title={saved.kind === 'failed' ? strings.identification.retry : strings.identification.identifyLater}
                  onPress={() => identifySavedPhoto(savedPhotoPath)}
                />
              </>
            )
          ) : null}
          <PlantForm
            species={species}
            onChangeSpecies={setSpecies}
            rooms={loaded.rooms}
            initial={loaded.plant}
            askLastWatered={false}
            saveTitle={t.save}
            onCancel={() => router.back()}
            onSave={async (details) => {
              await updatePlant(supabase, id, details);
              if (photo) {
                await setPlantPhoto(supabase, id, await readPhoto(photo));
                setPhoto(null);
              }
              router.back();
            }}
          />
        </>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  status: { flexDirection: 'row', alignItems: 'center', gap: 8 },
});
