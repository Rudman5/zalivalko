import { StyleSheet, Text, View } from 'react-native';

import { Ionicons } from '@/components/icons';
import { useColors } from '@/components/ui';

/** What a DateField shows: its label, then the day in words and as a date, with a calendar icon. */
export function DateFieldFace({ label, words, date }: { label: string; words: string; date: string }) {
  const colors = useColors();
  return (
    <View style={styles.field}>
      <Text style={[styles.label, { color: colors.muted }]}>{label}</Text>
      <View style={[styles.box, { borderColor: colors.border, backgroundColor: colors.field }]}>
        <View style={styles.text}>
          <Text style={[styles.words, { color: colors.text }]}>{words}</Text>
          <Text style={[styles.date, { color: colors.muted }]}>{date}</Text>
        </View>
        <Ionicons name="calendar-outline" size={22} color={colors.muted} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  field: { gap: 6 },
  label: { fontSize: 14, fontWeight: '600' },
  box: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  text: { flex: 1, gap: 2 },
  words: { fontSize: 18 },
  date: { fontSize: 14 },
});
