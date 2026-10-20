import { router } from 'expo-router';
import { useEffect, useState } from 'react';

import { PlantForm } from '@/components/plants';
import { Button, ErrorText, Screen, Title } from '@/components/ui';
import { createPlant } from '@/data/plants';
import { listRooms, type Room } from '@/data/rooms';
import { wateringInstant } from '@/lib/days';
import { supabase } from '@/lib/supabase';
import { strings } from '@/strings';

const t = strings.plantForm;

/** Adds a Plant to one of the Household's Rooms, recording when it was last watered. */
export default function AddPlantScreen() {
  const [rooms, setRooms] = useState<Room[] | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);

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
        <PlantForm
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
            router.replace({ pathname: '/plants/[id]', params: { id: plant.id } });
          }}
        />
      )}
    </Screen>
  );
}
