import * as SplashScreen from 'expo-splash-screen';
import { useEffect } from 'react';

import { strings } from '@/strings';

import { Body, Card, Screen, Title } from './ui';

const t = strings.installGuide;

/**
 * iPhone and iPad Safari, outside the Home Screen, see only this. A sign-in here wouldn't carry
 * over to the Home Screen app, and Safari itself never gets Reminders.
 */
export function InstallGuide() {
  useEffect(() => {
    SplashScreen.hideAsync();
  }, []);
  return (
    <Screen>
      <Title>{t.title}</Title>
      <Body>{t.body}</Body>
      <Card>
        {t.steps.map((step, i) => (
          <Body key={step}>{`${i + 1}. ${step}`}</Body>
        ))}
      </Card>
    </Screen>
  );
}
