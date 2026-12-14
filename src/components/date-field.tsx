import DateTimePicker from '@react-native-community/datetimepicker';
import { useState } from 'react';
import { Pressable } from 'react-native';

import { DateFieldFace } from '@/components/date-field-face';

export type DateFieldProps = {
  label: string;
  /** The chosen calendar day, `YYYY-MM-DD`. */
  value: string;
  /** The earliest and latest days that can be chosen, `YYYY-MM-DD`. */
  min: string;
  max: string;
  onChange: (day: string) => void;
  /** The chosen day in words, e.g. "Yesterday", and as a date. */
  words: string;
  date: string;
};

/** A calendar day, chosen from the phone's calendar popup. (The website's is date-field.web.tsx.) */
export function DateField({ label, value, min, max, onChange, words, date }: DateFieldProps) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${label} ${words}, ${date}`}
        onPress={() => setOpen(true)}
        style={({ pressed }) => pressed && { opacity: 0.6 }}>
        <DateFieldFace label={label} words={words} date={date} />
      </Pressable>
      {open ? (
        <DateTimePicker
          value={toDate(value)}
          mode="date"
          minimumDate={toDate(min)}
          maximumDate={toDate(max)}
          onChange={(event, picked) => {
            setOpen(false);
            if (event.type === 'set' && picked) onChange(clamp(toDay(picked), min, max));
          }}
        />
      ) : null}
    </>
  );
}

function toDate(day: string): Date {
  const [y, m, d] = day.split('-').map(Number);
  return new Date(y, m - 1, d, 12);
}

function toDay(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function clamp(day: string, min: string, max: string): string {
  return day < min ? min : day > max ? max : day;
}
