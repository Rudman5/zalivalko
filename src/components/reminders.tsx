import DateTimePicker from '@react-native-community/datetimepicker';
import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Linking, Platform, Text, View } from 'react-native';

import { Body, Button, Card, ErrorText, Heading, Row, TextButton, useColors } from '@/components/ui';
import {
  DEFAULT_REMINDER_TIME,
  getMyReminderSettings,
  getMyReminderStyle,
  setMyReminderSettings,
  setMyReminderStyle,
  type ReminderSettings,
  type ReminderStyle,
} from '@/data/reminders';
import { deviceTimeZone } from '@/lib/days';
import { supabase } from '@/lib/supabase';
import {
  notificationPermission,
  turnOnReminders,
  useShouldAskForReminders,
  type NotificationPermission,
} from '@/notifications/reminders';
import { strings } from '@/strings';

const t = strings.reminders;
const ts = strings.settings;

/** Settings' Reminders section: the Member's Reminder time, and whether notifications are on. */
export function ReminderSettingsEditor() {
  const colors = useColors();
  const [settings, setSettings] = useState<ReminderSettings | null>(null);
  const [permission, setPermission] = useState<{ status: NotificationPermission; canAskAgain: boolean } | null>(
    null,
  );
  const [picking, setPicking] = useState(false);
  const [message, setMessage] = useState<{ error: boolean; text: string } | null>(null);

  useEffect(() => {
    getMyReminderSettings(supabase)
      .then(setSettings)
      .catch(() => setSettings({ reminderTime: DEFAULT_REMINDER_TIME, timeZone: deviceTimeZone() }));
    notificationPermission().then(setPermission).catch(() => {});
  }, []);

  const time = settings?.reminderTime ?? DEFAULT_REMINDER_TIME;
  const timeZone = deviceTimeZone();

  async function save(reminderTime: string) {
    const previous = settings;
    setSettings({ reminderTime, timeZone });
    setMessage(null);
    try {
      // The time is read on this device's clock, so its time zone goes with it.
      await setMyReminderSettings(supabase, { reminderTime, timeZone });
      setMessage({ error: false, text: ts.reminderTimeSaved });
    } catch {
      setSettings(previous);
      setMessage({ error: true, text: ts.reminderTimeFailed });
    }
  }

  async function turnOn() {
    if (permission?.canAskAgain) {
      await turnOnReminders().catch(() => false);
      setPermission(await notificationPermission());
    } else {
      // Android won't ask again: notifications can only be allowed in the system settings.
      Linking.openSettings();
    }
  }

  const [hours, minutes] = time.split(':').map(Number);
  return (
    <>
      <Card>
        <Row>
          <View style={{ flex: 1 }}>
            <Text style={{ fontSize: 28, fontWeight: '600', color: colors.text }}>{time}</Text>
          </View>
          <TextButton
            title={ts.changeReminderTime}
            accessibilityLabel={ts.reminderTimeLabel(time)}
            onPress={() => setPicking(true)}
          />
        </Row>
        <Body muted>{ts.reminderTimeHelp(timeZone)}</Body>
      </Card>
      {picking ? (
        <DateTimePicker
          value={new Date(2000, 0, 1, hours, minutes)}
          mode="time"
          is24Hour
          onChange={(event, date) => {
            setPicking(false);
            if (event.type === 'set' && date) {
              save(`${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`);
            }
          }}
        />
      ) : null}
      {message?.error ? <ErrorText>{message.text}</ErrorText> : null}
      {message && !message.error ? <Body muted>{message.text}</Body> : null}
      {permission && permission.status !== 'granted' ? (
        <>
          <Body muted>{ts.notificationsOff}</Body>
          {permission.canAskAgain || Platform.OS !== 'web' ? (
            <Button title={ts.turnOnNotifications} variant="secondary" onPress={turnOn} />
          ) : (
            <Body muted>{ts.notificationsRefusedOnWeb}</Body>
          )}
        </>
      ) : null}
    </>
  );
}

/** In Settings: one Reminder per due Plant (the default) or a single daily digest. */
export function ReminderStyleChooser() {
  const [style, setStyle] = useState<ReminderStyle | null>(null);
  const [busy, setBusy] = useState<ReminderStyle | null>(null);
  const [failed, setFailed] = useState(false);

  useFocusEffect(
    useCallback(() => {
      getMyReminderStyle(supabase)
        .then(setStyle)
        .catch(() => {});
    }, []),
  );

  async function choose(next: ReminderStyle) {
    if (next === style || busy) return;
    setBusy(next);
    setFailed(false);
    try {
      await setMyReminderStyle(supabase, next);
      setStyle(next);
    } catch {
      setFailed(true);
    } finally {
      setBusy(null);
    }
  }

  if (style === null) return null;
  return (
    <>
      <Heading>{ts.reminderStyle}</Heading>
      <Row>
        <View style={{ flex: 1, minWidth: 140 }}>
          <Button
            title={ts.reminderStylePlant}
            variant={style === 'plant' ? 'primary' : 'secondary'}
            busy={busy === 'plant'}
            onPress={() => choose('plant')}
          />
        </View>
        <View style={{ flex: 1, minWidth: 140 }}>
          <Button
            title={ts.reminderStyleDigest}
            variant={style === 'digest' ? 'primary' : 'secondary'}
            busy={busy === 'digest'}
            onPress={() => choose('digest')}
          />
        </View>
      </Row>
      <Body muted>{style === 'digest' ? ts.reminderStyleDigestHelp : ts.reminderStylePlantHelp}</Body>
      {failed ? <ErrorText>{ts.reminderStyleFailed}</ErrorText> : null}
    </>
  );
}

/**
 * Explains Reminders before the notification permission prompt (Android's, or the browser's). Shown on the Agenda once
 * the Household has a Plant to be reminded about, until the Member answers.
 */
export function AskForReminders() {
  const { ask, dismiss, done } = useShouldAskForReminders();
  const [busy, setBusy] = useState(false);
  if (!ask) return null;

  async function allow() {
    setBusy(true);
    try {
      await turnOnReminders();
    } catch {
      // Registering is retried on the next start.
    } finally {
      setBusy(false);
      done();
    }
  }

  return (
    <Card>
      <Heading>{t.askTitle}</Heading>
      <Body>{t.askBody}</Body>
      <Button title={t.askAllow} busy={busy} onPress={allow} />
      <TextButton title={t.askLater} onPress={dismiss} />
    </Card>
  );
}
