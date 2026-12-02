import { router } from 'expo-router';
import { useEffect, useState } from 'react';

import { showDialog } from '@/components/dialog';
import { IdentificationPanel } from '@/components/identification';
import { PhotoField, readPhoto, type PickedPhoto } from '@/components/photos';
import { PlantForm } from '@/components/plants';
import { Button, ErrorText, Screen, Title } from '@/components/ui';
import { createPlant, setPlantPhoto, type Species } from '@/data/plants';
import { listRooms, type Room } from '@/data/rooms';
import { wateringInstant } from '@/lib/days';
import { supabase } from '@/lib/supabase';
import { strings } from '@/strings';

const t = strings.plantForm;

/**
 * Adds a Plant to one of the Household's Rooms, recording when it was last watered. A photo
 * starts Identification, whose candidates can set the Species.
 */
export default function AddPlantScreen() {
  const [rooms, setRooms] = useState<Room[] | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [photo, setPhoto] = useState<PickedPhoto | null>(null);
  const [species, setSpecies] = useState<Species | null>(null);

  async function load() {
    try {
      setRooms(await listRooms(supabase));
      setLoadFailed(false);
    } catch {
      setLoadFailed(true);
    }
  }

  useEffect(() => {
    load();
  }, []);

  return (
    <Screen>
      <Title>{t.addTitle}</Title>
      {loadFailed ? (
        <>
          <ErrorText>{strings.agenda.loadFailed}</ErrorText>
          <Button title={strings.agenda.retry} variant="secondary" onPress={load} />
        </>
      ) : rooms === null ? null : (
        <>
          <PhotoField name="" currentPhotoPath={null} picked={photo} onPick={setPhoto} />
          {photo ? <IdentificationPanel photo={photo} chosen={species} onChoose={setSpecies} /> : null}
          <PlantForm
            species={species}
            onChangeSpecies={setSpecies}
            rooms={rooms}
            initial={{}}
            askLastWatered
            saveTitle={t.add}
            onCancel={() => router.back()}
            onSave={async (details, daysAgo) => {
              const plant = await createPlant(supabase, {
                ...details,
                lastWateredAt: wateringInstant(daysAgo),
              });
              if (photo) {
                // The Plant exists now: don't fail the save, inviting a duplicate, over its photo.
                try {
                  await setPlantPhoto(supabase, plant.id, await readPhoto(photo));
                } catch {
                  showDialog({ title: strings.photo.uploadFailed });
                }
              }
              router.replace({ pathname: '/plants/[id]', params: { id: plant.id } });
            }}
          />
        </>
      )}
    </Screen>
  );
}
