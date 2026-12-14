import { useCallback, useState } from 'react';

// What screens last loaded, kept for as long as the app is open, so a screen opened again shows
// it straight away while it reloads, rather than an empty page that then jumps into place.
const remembered = new Map<string, unknown>();

/** Like useState, but starts from what `key` last held, and keeps what it's set to. */
export function useRemembered<T>(key: string, initial: () => T): [T, (value: T) => void] {
  const [value, setValue] = useState<T>(() => (remembered.has(key) ? (remembered.get(key) as T) : initial()));
  const set = useCallback(
    (next: T) => {
      remembered.set(key, next);
      setValue(next);
    },
    [key],
  );
  return [value, set];
}

/** What `key` last held, if anything. */
export function rememberedValue<T>(key: string): T | undefined {
  return remembered.get(key) as T | undefined;
}

/** Forgets everything, e.g. on signing out or switching Household. */
export function forgetRemembered() {
  remembered.clear();
}

/** The Household's Plants and Rooms, as the Agenda and the Plants tab last loaded them. */
export const PLANTS_AND_ROOMS = 'plants-and-rooms';
