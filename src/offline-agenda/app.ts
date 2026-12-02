import AsyncStorage from '@react-native-async-storage/async-storage';

import { createOfflineAgenda } from './snapshot';

export type { AgendaData } from './snapshot';

const STORAGE_KEY = 'zalivalko.offline-agenda.v1';

/** The app's last known Agenda, kept in AsyncStorage (localStorage on the web). */
export const offlineAgenda = createOfflineAgenda({
  storage: {
    read: () => AsyncStorage.getItem(STORAGE_KEY),
    write: (value) => AsyncStorage.setItem(STORAGE_KEY, value),
    remove: () => AsyncStorage.removeItem(STORAGE_KEY),
  },
});
