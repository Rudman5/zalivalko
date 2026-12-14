import { createElement } from 'react';
import { StyleSheet, View } from 'react-native';

import { DateFieldFace } from '@/components/date-field-face';
import type { DateFieldProps } from '@/components/date-field';

/**
 * A calendar day, chosen from the browser's own date picker: an invisible date input over the
 * field, so a tap opens the iPhone's calendar popup.
 */
export function DateField({ label, value, min, max, onChange, words, date }: DateFieldProps) {
  return (
    <View style={styles.wrap}>
      <DateFieldFace label={label} words={words} date={date} />
      {createElement('input', {
        type: 'date',
        value,
        min,
        max,
        'aria-label': `${label} ${words}, ${date}`,
        // Cleared, or out of range on a browser that lets that through: keep what was chosen.
        onChange: (event: { target: { value: string } }) => {
          const day = event.target.value;
          if (day) onChange(day < min ? min : day > max ? max : day);
        },
        style: {
          position: 'absolute',
          inset: 0,
          width: '100%',
          height: '100%',
          opacity: 0,
          cursor: 'pointer',
          border: 'none',
          padding: 0,
          margin: 0,
        },
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { position: 'relative' },
});
