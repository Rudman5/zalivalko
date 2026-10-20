import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Crypto from 'expo-crypto';
import { AppState } from 'react-native';

import { waterPlant, WateringError } from '@/data/waterings';
import { supabase } from '@/lib/supabase';

import { createWateringQueue, type SendResult } from './queue';

export type { QueuedWatering } from './queue';

const STORAGE_KEY = 'zalivalko.watering-queue.v1';

/**
 * The app's one offline Watering queue, kept in AsyncStorage and sent with the signed-in
 * Member's session. Usable outside React too, e.g. from a notification's Watered action:
 * `wateringQueue.water(plantId, memberId)`.
 */
export const wateringQueue = createWateringQueue({
  // Hermes has no crypto.randomUUID.
  newId: () => Crypto.randomUUID(),
  storage: {
    read: () => AsyncStorage.getItem(STORAGE_KEY),
    write: (value) => AsyncStorage.setItem(STORAGE_KEY, value),
  },
  async send(watering): Promise<SendResult> {
    // Read from the device, so this works offline too.
    const { data } = await supabase.auth.getSession();
    // Signed out, or someone else signed in since: it can't be sent as the Member who tapped.
    if (data.session?.user.id !== watering.memberId) return 'refused';
    try {
      await waterPlant(supabase, watering.plantId, { id: watering.id, wateredAt: watering.wateredAt });
      return 'recorded';
    } catch (e) {
      // Deleted meanwhile, and the like. Anything else (no connection) is tried again later.
      if (e instanceof WateringError) return 'refused';
      throw e;
    }
  },
});

// Coming back to the app is a good moment to try again.
AppState.addEventListener('change', (state) => {
  if (state === 'active') void wateringQueue.flush();
});
