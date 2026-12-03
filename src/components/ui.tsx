import type { ReactNode } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  useColorScheme,
  View,
  type TextInputProps,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

// Content never stretches wider than this, so screens read well on tablets too.
const MAX_CONTENT_WIDTH = 520;

const palette = {
  light: {
    background: '#F6F8F4',
    text: '#1B2A1E',
    muted: '#5A6B5D',
    border: '#C9D3C9',
    field: '#FFFFFF',
    chip: '#E8EEE9',
    late: '#B3261E',
    due: '#B86A00',
    water: '#1F6FB8',
    waterOnDark: '#9CC8F0',
  },
  dark: {
    background: '#101612',
    text: '#E7EFE8',
    muted: '#9DB0A0',
    border: '#334037',
    field: '#18211B',
    chip: '#223029',
    late: '#F2877E',
    due: '#F0B056',
    water: '#6FB1EA',
    waterOnDark: '#1F6FB8',
  },
};
export const accent = '#2E7D4F';
export const danger = '#C0392B';

export function useColors() {
  return palette[useColorScheme() === 'dark' ? 'dark' : 'light'];
}

/** A centred, scrollable column that is full width on phones and capped on tablets. */
export function Screen({ children }: { children: ReactNode }) {
  const colors = useColors();
  return (
    <SafeAreaView style={[styles.fill, { backgroundColor: colors.background }]}>
      <KeyboardAvoidingView
        style={styles.fill}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
          <View style={styles.column}>{children}</View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

export function Title({ children }: { children: ReactNode }) {
  return <Text style={[styles.title, { color: useColors().text }]}>{children}</Text>;
}

export function Heading({ children }: { children: ReactNode }) {
  return <Text style={[styles.heading, { color: useColors().muted }]} accessibilityRole="header">{children}</Text>;
}

/** A bordered group of rows, e.g. a list of Members. */
export function Card({ children }: { children: ReactNode }) {
  const colors = useColors();
  return <View style={[styles.card, { borderColor: colors.border, backgroundColor: colors.field }]}>{children}</View>;
}

/** Large, spaced-out text that is easy to read aloud, such as an invite code. */
export function BigCode({ children }: { children: string }) {
  return (
    <Text selectable style={[styles.bigCode, { color: useColors().text }]}>
      {children}
    </Text>
  );
}

export function Body({ children, muted, selectable }: { children: ReactNode; muted?: boolean; selectable?: boolean }) {
  const colors = useColors();
  return (
    <Text selectable={selectable} style={[styles.body, { color: muted ? colors.muted : colors.text }]}>
      {children}
    </Text>
  );
}

export function ErrorText({ children }: { children: ReactNode }) {
  return <Text style={[styles.body, { color: danger }]}>{children}</Text>;
}

export function Field({ label, ...input }: TextInputProps & { label: string }) {
  const colors = useColors();
  return (
    <View style={styles.field}>
      <Text style={[styles.label, { color: colors.muted }]}>{label}</Text>
      <TextInput
        placeholderTextColor={colors.muted}
        {...input}
        style={[styles.input, { color: colors.text, borderColor: colors.border, backgroundColor: colors.field }]}
      />
    </View>
  );
}

export function Button({
  title,
  onPress,
  busy,
  variant = 'primary',
}: {
  title: string;
  onPress: () => void;
  busy?: boolean;
  variant?: 'primary' | 'secondary' | 'danger';
}) {
  const filled = variant !== 'secondary';
  const color = variant === 'danger' ? danger : accent;
  return (
    <Pressable
      accessibilityRole="button"
      disabled={busy}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        filled ? { backgroundColor: color } : { borderColor: color, borderWidth: 1 },
        (pressed || busy) && { opacity: 0.7 },
      ]}>
      {busy ? (
        <ActivityIndicator color={filled ? '#FFFFFF' : color} />
      ) : (
        <Text style={[styles.buttonText, { color: filled ? '#FFFFFF' : color }]}>{title}</Text>
      )}
    </Pressable>
  );
}

/** A compact, text-only button for actions inside a list row. */
export function TextButton({
  title,
  onPress,
  danger: isDanger,
  accessibilityLabel,
}: {
  title: string;
  onPress: () => void;
  danger?: boolean;
  accessibilityLabel?: string;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      onPress={onPress}
      hitSlop={8}
      style={({ pressed }) => [styles.textButton, pressed && { opacity: 0.6 }]}>
      <Text style={[styles.textButtonText, { color: isDanger ? danger : accent }]}>{title}</Text>
    </Pressable>
  );
}

/** One line in a Card: a label on the left, actions on the right, wrapping on narrow screens. */
export function Row({ children }: { children: ReactNode }) {
  return <View style={styles.row}>{children}</View>;
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 12, minHeight: 44 },
  textButton: { paddingVertical: 8, paddingHorizontal: 4 },
  textButtonText: { fontSize: 16, fontWeight: '600' },
  fill: { flex: 1 },
  scroll: { flexGrow: 1, justifyContent: 'center', padding: 24 },
  column: { width: '100%', maxWidth: MAX_CONTENT_WIDTH, alignSelf: 'center', gap: 16 },
  title: { fontSize: 28, fontWeight: '700' },
  heading: { fontSize: 14, fontWeight: '700', textTransform: 'uppercase', letterSpacing: 0.5, marginTop: 8 },
  card: { borderWidth: 1, borderRadius: 10, padding: 14, gap: 10 },
  bigCode: { fontSize: 36, fontWeight: '700', letterSpacing: 6, fontVariant: ['tabular-nums'] },
  body: { fontSize: 16, lineHeight: 22 },
  field: { gap: 6 },
  label: { fontSize: 14, fontWeight: '600' },
  input: { borderWidth: 1, borderRadius: 10, paddingHorizontal: 14, paddingVertical: 12, fontSize: 18 },
  button: { borderRadius: 10, paddingVertical: 14, alignItems: 'center', minHeight: 50, justifyContent: 'center' },
  buttonText: { fontSize: 17, fontWeight: '600' },
});
