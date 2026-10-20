import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';

import { PhotoField, readPhoto, type PickedPhoto } from '@/components/photos';
import { PlantForm } from '@/components/plants';
import { Button, ErrorText, Screen, Title } from '@/components/ui';
import { getPlant, PlantError, setPlantPhoto, updatePlant, type Plant } from '@/data/plants';
import { listRooms, type Room } from '@/data/rooms';
import { supabase } from '@/lib/supabase';
import { strings } from '@/strings';

const t = strings.plantForm;

/** Edits a Plant's details. Choosing another Room moves it there. */
export default function EditPlantScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [loaded, setLoaded] = useState<{ plant: Plant; rooms: Room[] } | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const [photo, setPhoto] = useState<PickedPhoto | null>(null);

  const load = useCallback(async () => {
    try {
      const [plant, rooms] = await Promise.all([getPlant(supabase, id), listRooms(supabase)]);
      setLoaded({ plant, rooms });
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
          <PlantForm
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
