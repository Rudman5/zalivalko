// Dialogs in the browser: an in-app modal with the same title, message and buttons as
// Android's Alert. Escape, a tap outside or the cancel button closes it (dialog-queue.ts).
import { useEffect, useRef, useState, useSyncExternalStore, type ComponentRef } from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';

import { createDialogQueue } from './dialog-queue';
import type * as Native from './dialog';
import { accent, danger, useColors } from './ui';

const dialogs = createDialogQueue();

export const showDialog: typeof Native.showDialog = (dialog) => {
  dialogs.show(dialog);
};

export const DialogHost: typeof Native.DialogHost = () => {
  const dialog = useSyncExternalStore(dialogs.subscribe, dialogs.current);
  const colors = useColors();
  const firstFocus = useRef<ComponentRef<typeof Pressable>>(null);
  const [focused, setFocused] = useState<number | null>(null);

  // Start on the cancel button, so Enter never confirms a destructive action by accident.
  useEffect(() => {
    if (dialog) firstFocus.current?.focus();
  }, [dialog]);

  if (!dialog) return null;
  const focusIndex = Math.max(
    dialog.buttons.findIndex((button) => button.style === 'cancel'),
    0,
  );
  return (
    <Modal transparent visible animationType="fade" onRequestClose={() => dialogs.dismiss(dialog)}>
      <View style={styles.backdrop}>
        <Pressable
          style={StyleSheet.absoluteFill}
          onPress={() => dialogs.dismiss(dialog)}
          focusable={false}
          aria-hidden
        />
        <View
          role="alertdialog"
          aria-modal
          aria-labelledby="dialog-title"
          aria-describedby={dialog.message ? 'dialog-message' : undefined}
          style={[styles.dialog, { backgroundColor: colors.field, borderColor: colors.border }]}>
          <Text id="dialog-title" role="heading" style={[styles.title, { color: colors.text }]}>
            {dialog.title}
          </Text>
          {dialog.message ? (
            <Text id="dialog-message" style={[styles.message, { color: colors.muted }]}>
              {dialog.message}
            </Text>
          ) : null}
          <View style={styles.buttons}>
            {dialog.buttons.map((button, index) => (
              <Pressable
                key={index}
                ref={index === focusIndex ? firstFocus : undefined}
                role="button"
                onPress={() => dialogs.press(index, dialog)}
                onFocus={() => setFocused(index)}
                onBlur={() => setFocused((current) => (current === index ? null : current))}
                style={({ pressed }) => [
                  styles.button,
                  focused === index && { borderColor: accent },
                  pressed && { opacity: 0.6 },
                ]}>
                <Text
                  style={[
                    styles.buttonText,
                    { color: button.style === 'destructive' ? danger : button.style === 'cancel' ? colors.muted : accent },
                  ]}>
                  {button.text}
                </Text>
              </Pressable>
            ))}
          </View>
        </View>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
    backgroundColor: 'rgba(0, 0, 0, 0.45)',
  },
  dialog: { width: '100%', maxWidth: 400, borderRadius: 16, borderWidth: 1, padding: 20, gap: 12 },
  title: { fontSize: 19, fontWeight: '700' },
  message: { fontSize: 16, lineHeight: 22 },
  buttons: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'flex-end', gap: 4, marginTop: 4 },
  button: { paddingHorizontal: 12, paddingVertical: 10, borderRadius: 8, borderWidth: 2, borderColor: 'transparent' },
  buttonText: { fontSize: 16, fontWeight: '700' },
});
