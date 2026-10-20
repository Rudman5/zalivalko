// Watering rules: pure functions shared by the app and the Supabase Edge Functions.
// Rules for this folder: relative imports with explicit `.ts` extensions, no packages,
// no platform globals, no I/O. Pass dates and times in.
export { DEFAULT_WINTER, isInWinter, type MonthDay, type Winter } from './winter.ts';
