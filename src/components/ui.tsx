import { router } from 'expo-router';
import { useEffect, useRef, type ComponentProps, type ReactNode } from 'react';
import {
  ActivityIndicator,
  Animated,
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

import { Ionicons } from '@/components/icons';
import { strings } from '@/strings';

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
    waterSoft: '#DCEAF7',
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
    waterSoft: '#1D3448',
    waterOnDark: '#1F6FB8',
  },
};
export const accent = '#2E7D4F';
export const danger = '#C0392B';

export function useColors() {
  return palette[useColorScheme() === 'dark' ? 'dark' : 'light'];
}

/**
 * A centred, scrollable column that is full width on phones and capped on tablets. `top` (a
 * TopBar) stays above the scrolling content, which then starts at the top. In a tab, the tab
 * bar keeps clear of the bottom edge.
 */
export function Screen({ children, top, tab }: { children: ReactNode; top?: ReactNode; tab?: boolean }) {
  const colors = useColors();
  return (
    <SafeAreaView
      edges={tab ? ['top', 'left', 'right'] : undefined}
      style={[styles.fill, { backgroundColor: colors.background }]}>
      {top ? <View style={styles.top}>{top}</View> : null}
      <KeyboardAvoidingView
        style={styles.fill}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView
          contentContainerStyle={[styles.scroll, top ? styles.scrollUnderTop : null]}
          keyboardShouldPersistTaps="handled">
          <View style={styles.column}>{children}</View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

/** Back to the previous screen, or to the Agenda when there is none (e.g. a reloaded page). */
export function goBack() {
  if (router.canGoBack()) router.back();
  else router.replace('/');
}

/** A back arrow on the left, an optional heading in the middle and an action on the right. */
export function TopBar({ heading, right }: { heading?: string; right?: ReactNode }) {
  const colors = useColors();
  return (
    <View style={styles.topBar}>
      <IconButton icon="arrow-back" label={strings.topBar.back} onPress={goBack} />
      <Text
        accessibilityRole="header"
        numberOfLines={1}
        style={[styles.topBarHeading, { color: colors.text }]}>
        {heading ?? ''}
      </Text>
      <View style={styles.topBarRight}>{right}</View>
    </View>
  );
}

/** A round button showing only an icon, with `label` read out. */
export function IconButton({
  icon,
  label,
  onPress,
  busy,
  selected,
  danger: isDanger,
}: {
  icon: ComponentProps<typeof Ionicons>['name'];
  label: string;
  onPress: () => void;
  busy?: boolean;
  /** Shown filled, e.g. a Mute that is on. */
  selected?: boolean;
  /** A red icon, for deleting. */
  danger?: boolean;
}) {
  const colors = useColors();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ busy, selected }}
      disabled={busy}
      onPress={onPress}
      hitSlop={4}
      style={({ pressed }) => [
        styles.iconButton,
        { backgroundColor: selected ? colors.chip : colors.field, borderColor: colors.border },
        (pressed || busy) && { opacity: 0.6 },
      ]}>
      <Ionicons name={icon} size={20} color={isDanger ? danger : colors.text} />
    </Pressable>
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

/**
 * A labelled text input. `invalid` gives it a red border. Changing `flashKey` briefly outlines
 * it in green, e.g. when a suggestion was filled in.
 */
export function Field({
  label,
  invalid,
  flashKey,
  style,
  ...input
}: TextInputProps & { label: string; invalid?: boolean; flashKey?: number }) {
  const colors = useColors();
  const flash = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (!flashKey) return;
    flash.setValue(1);
    Animated.timing(flash, { toValue: 0, duration: 700, useNativeDriver: false }).start();
  }, [flashKey, flash]);

  const borderColor = flash.interpolate({
    inputRange: [0, 1],
    outputRange: [invalid ? danger : colors.border, accent],
  });
  return (
    <View style={styles.field}>
      <Text style={[styles.label, { color: invalid ? danger : colors.muted }]}>{label}</Text>
      <Animated.View style={[styles.inputFrame, { borderColor, backgroundColor: colors.field }]}>
        <TextInput {...input} style={[styles.input, { color: colors.text }, style]} />
      </Animated.View>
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
  scrollUnderTop: { justifyContent: 'flex-start', paddingTop: 8 },
  top: { width: '100%', maxWidth: MAX_CONTENT_WIDTH + 48, alignSelf: 'center', paddingHorizontal: 24, paddingTop: 8 },
  topBar: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 44 },
  topBarHeading: { flex: 1, textAlign: 'center', fontSize: 17, fontWeight: '600' },
  topBarRight: { minWidth: 40, alignItems: 'flex-end' },
  iconButton: { width: 40, height: 40, borderRadius: 20, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  column: { width: '100%', maxWidth: MAX_CONTENT_WIDTH, alignSelf: 'center', gap: 16 },
  title: { fontSize: 28, fontWeight: '700' },
  heading: { fontSize: 14, fontWeight: '700', textTransform: 'uppercase', letterSpacing: 0.5, marginTop: 8 },
  card: { borderWidth: 1, borderRadius: 10, padding: 14, gap: 10 },
  bigCode: { fontSize: 36, fontWeight: '700', letterSpacing: 6, fontVariant: ['tabular-nums'] },
  body: { fontSize: 16, lineHeight: 22 },
  field: { gap: 6 },
  label: { fontSize: 14, fontWeight: '600' },
  inputFrame: { borderWidth: 1, borderRadius: 10 },
  input: { paddingHorizontal: 14, paddingVertical: 12, fontSize: 18 },
  button: { borderRadius: 10, paddingVertical: 14, alignItems: 'center', minHeight: 50, justifyContent: 'center' },
  buttonText: { fontSize: 17, fontWeight: '600' },
});
