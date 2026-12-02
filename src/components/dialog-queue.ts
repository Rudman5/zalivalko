// The dialogs waiting to be shown in the browser, one at a time, the way Android's Alert
// stacks them. Plain TypeScript so it can be tested without a screen; dialog.web.tsx draws it.
import { strings } from '../strings.ts';

export type DialogButton = {
  text: string;
  /** `cancel` runs when the dialog is dismissed; `destructive` is drawn in red. */
  style?: 'default' | 'cancel' | 'destructive';
  onPress?: () => void;
};

export type Dialog = {
  title: string;
  message?: string;
  /** Without buttons the dialog gets a single OK. */
  buttons?: DialogButton[];
  /** Runs when the dialog is dismissed and has no cancel button. */
  onDismiss?: () => void;
};

export type ShownDialog = Dialog & { buttons: DialogButton[] };

export function createDialogQueue() {
  const waiting: ShownDialog[] = [];
  const listeners = new Set<() => void>();
  const changed = () => listeners.forEach((listener) => listener());

  /** Closes `dialog` if it is the one shown, and says whether it was. */
  function close(dialog: ShownDialog | null): dialog is ShownDialog {
    if (!dialog || waiting[0] !== dialog) return false;
    waiting.shift();
    changed();
    return true;
  }

  return {
    current: (): ShownDialog | null => waiting[0] ?? null,

    show(dialog: Dialog): ShownDialog {
      const shown = { ...dialog, buttons: dialog.buttons?.length ? dialog.buttons : [{ text: strings.dialog.ok }] };
      waiting.push(shown);
      if (waiting.length === 1) changed();
      return shown;
    },

    /** Presses a button of `dialog` (the shown one by default); ignored once it has closed. */
    press(index: number, dialog: ShownDialog | null = waiting[0] ?? null) {
      if (!close(dialog)) return;
      dialog.buttons[index]?.onPress?.();
    },

    /** Escape or a tap outside: the same as its cancel button. */
    dismiss(dialog: ShownDialog | null = waiting[0] ?? null) {
      if (!close(dialog)) return;
      const cancel = dialog.buttons.find((button) => button.style === 'cancel');
      if (cancel) cancel.onPress?.();
      else dialog.onDismiss?.();
    },

    subscribe(listener: () => void): () => void {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}
