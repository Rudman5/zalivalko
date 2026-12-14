import { useCallback, useState } from 'react';

// What screens last loaded, kept for as long as the app is open, so a screen opened again shows
// it straight away while it reloads, rather than an empty page that then jumps into place.
//
// Everything belongs to one person's Household (the scope, set by MyHouseholdProvider). Keys
// include it, so a load that finishes after a switch or sign-out lands under the scope it was
// loaded for and never shows up in another.
const remembered = new Map<string, unknown>();
let scope = '';

/** Says whose data is being remembered; a new scope forgets everything remembered before. */
export function setRememberedScope(next: string) {
  if (next === scope) return;
  remembered.clear();
  scope = next;
}

/** Like useState, but starts from what `key` last held in the current scope, and keeps what it's set to. */
export function useRemembered<T>(key: string, initial: () => T): [T, (value: T) => void] {
  const scopedKey = `${scope}|${key}`;
  const [state, setState] = useState<{ key: string; value: T }>(() => ({
    key: scopedKey,
    value: remembered.has(scopedKey) ? (remembered.get(scopedKey) as T) : initial(),
  }));
  const set = useCallback(
    (value: T) => {
      remembered.set(scopedKey, value);
      setState({ key: scopedKey, value });
    },
    [scopedKey],
  );
  // Set under another scope (or key): not this one's.
  const value =
    state.key === scopedKey ? state.value : remembered.has(scopedKey) ? (remembered.get(scopedKey) as T) : initial();
  return [value, set];
}

/** What `key` last held in the current scope, if anything. */
export function rememberedValue<T>(key: string): T | undefined {
  return remembered.get(`${scope}|${key}`) as T | undefined;
}

/** The Household's Plants and Rooms, as the Agenda and the Plants tab last loaded them. */
export const PLANTS_AND_ROOMS = 'plants-and-rooms';
