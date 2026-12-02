import { describe, expect, it } from 'vitest';

import { createDialogQueue } from './dialog-queue.ts';

function deletePlantConfirmation(log: string[]) {
  return {
    title: 'Delete Monstera?',
    message: 'Its Waterings are deleted too.',
    buttons: [
      { text: 'Cancel', style: 'cancel' as const, onPress: () => log.push('cancelled') },
      { text: 'Delete', style: 'destructive' as const, onPress: () => log.push('deleted') },
    ],
  };
}

describe('the dialog the Member sees in the browser', () => {
  it('shows nothing until a dialog is asked for', () => {
    expect(createDialogQueue().current()).toBeNull();
  });

  it('shows the confirmation with its buttons in order, cancel and destructive styling kept', () => {
    const dialogs = createDialogQueue();
    dialogs.show(deletePlantConfirmation([]));
    expect(dialogs.current()).toMatchObject({
      title: 'Delete Monstera?',
      message: 'Its Waterings are deleted too.',
      buttons: [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Delete', style: 'destructive' },
      ],
    });
  });

  it('gives a message without buttons an OK button that closes it', () => {
    const dialogs = createDialogQueue();
    dialogs.show({ title: "Couldn't open that photo." });
    expect(dialogs.current()?.buttons).toEqual([{ text: 'OK' }]);
    dialogs.press(0);
    expect(dialogs.current()).toBeNull();
  });

  it('does the destructive action only when its button is pressed, and closes', () => {
    const log: string[] = [];
    const dialogs = createDialogQueue();
    dialogs.show(deletePlantConfirmation(log));
    expect(log).toEqual([]);
    dialogs.press(1);
    expect(log).toEqual(['deleted']);
    expect(dialogs.current()).toBeNull();
  });

  it('cancels when dismissed (Escape or a tap outside): only the cancel button runs', () => {
    const log: string[] = [];
    const dialogs = createDialogQueue();
    dialogs.show(deletePlantConfirmation(log));
    dialogs.dismiss();
    expect(log).toEqual(['cancelled']);
    expect(dialogs.current()).toBeNull();
  });

  it('tells a dialog without a cancel button that it was dismissed', () => {
    const log: string[] = [];
    const dialogs = createDialogQueue();
    dialogs.show({
      title: 'Use the camera?',
      buttons: [{ text: 'Continue', onPress: () => log.push('continue') }],
      onDismiss: () => log.push('dismissed'),
    });
    dialogs.dismiss();
    expect(log).toEqual(['dismissed']);
  });

  it('shows dialogs asked for at once one after another', () => {
    const dialogs = createDialogQueue();
    dialogs.show({ title: 'First' });
    dialogs.show({ title: 'Second' });
    expect(dialogs.current()?.title).toBe('First');
    dialogs.press(0);
    expect(dialogs.current()?.title).toBe('Second');
    dialogs.dismiss();
    expect(dialogs.current()).toBeNull();
  });

  it('tells listeners when the shown dialog changes, until they stop listening', () => {
    const dialogs = createDialogQueue();
    let changes = 0;
    const stop = dialogs.subscribe(() => changes++);
    dialogs.show({ title: 'First' });
    dialogs.press(0);
    expect(changes).toBe(2);
    stop();
    dialogs.show({ title: 'Second' });
    expect(changes).toBe(2);
  });

  it('closes before the button runs, so the button can ask for the next dialog', () => {
    const dialogs = createDialogQueue();
    dialogs.show({
      title: 'Delete Monstera?',
      buttons: [{ text: 'Delete', onPress: () => dialogs.show({ title: 'Something went wrong.' }) }],
    });
    dialogs.press(0);
    expect(dialogs.current()?.title).toBe('Something went wrong.');
  });

  it('ignores a second press on a dialog that has already closed, leaving the next one alone', () => {
    const log: string[] = [];
    const dialogs = createDialogQueue();
    const first = dialogs.show(deletePlantConfirmation(log));
    dialogs.show({ title: 'Next', buttons: [{ text: 'Cancel' }, { text: 'Go', onPress: () => log.push('go') }] });
    dialogs.press(1, first);
    dialogs.press(1, first);
    dialogs.dismiss(first);
    expect(log).toEqual(['deleted']);
    expect(dialogs.current()?.title).toBe('Next');
  });
});
