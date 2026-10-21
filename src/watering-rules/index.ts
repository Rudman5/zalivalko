// Watering rules: pure functions shared by the app and the Supabase Edge Functions.
// Rules for this folder: relative imports with explicit `.ts` extensions, no packages,
// no platform globals, no I/O. Pass dates and times in.
export {
  daysInMonth,
  DEFAULT_WINTER,
  isInWinter,
  isValidMonthDay,
  type MonthDay,
  type Winter,
} from './winter.ts';
export {
  addDays,
  daysBetween,
  dueDate,
  dueStatus,
  intervalInForce,
  type DueStatus,
  type WateringIntervals,
} from './due.ts';
export {
  agenda,
  AGENDA_GROUPS,
  agendaGroup,
  type AgendaEntry,
  type AgendaGroup,
  type AgendaPlant,
} from './agenda.ts';
export {
  localDay,
  localDayAndTime,
  reminderPlan,
  type DigestReminder,
  type DuePlant,
  type PlantReminder,
  type Reminder,
  type ReminderMember,
  type ReminderPlant,
  type ReminderStyle,
} from './reminders.ts';
export {
  careSuggestion,
  type CareSources,
  type CareSuggestion,
} from './care-suggestion.ts';
export { speciesCheck, type CheckedCandidate } from './species-check.ts';
