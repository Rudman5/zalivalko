// The app's one way to ask or tell the Member something in a dialog. On Android it is the
// system Alert; dialog.web.tsx draws the same dialog in the browser, where Alert shows nothing.
// Nothing else uses Alert directly (scripts/check-rules.mjs).
import type { ReactNode } from 'react';
import { Alert } from 'react-native';

import type { Dialog } from './dialog-queue';

export type { Dialog, DialogButton } from './dialog-queue';

/**
 * Shows a dialog. Without buttons it has a single OK. A dialog with `onDismiss` can also be
 * closed with Back or a tap outside; on Android others can only be closed with a button.
 */
export function showDialog({ title, message, buttons, onDismiss }: Dialog): void {
  Alert.alert(title, message, buttons, onDismiss ? { cancelable: true, onDismiss } : undefined);
}

/** Draws the browser's dialogs; Android draws its own. Mounted once in the root layout. */
export function DialogHost(): ReactNode {
  return null;
}
