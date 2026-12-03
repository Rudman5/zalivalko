import * as SplashScreen from 'expo-splash-screen';
import { useEffect } from 'react';

import { strings } from '@/strings';

import { Body, Card, Screen, Title } from './ui';

const t = strings.installGuide;

function useHideSplash() {
  useEffect(() => {
    SplashScreen.hideAsync();
  }, []);
}

/**
 * iPhone and iPad Safari, outside the Home Screen, see only this. A sign-in here wouldn't carry
 * over to the Home Screen app, and Safari itself never gets Reminders.
 */
export function InstallGuide() {
  useHideSplash();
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

/**
 * Other browsers on an iPhone or iPad, and apps' in-app browsers, see only this: they can't add
 * to the Home Screen, so it asks for the page in Safari and shows the address to copy.
 */
export function OpenInSafari() {
  useHideSplash();
  const address = typeof window === 'undefined' ? '' : window.location.origin;
  return (
    <Screen>
      <Title>{strings.openInSafari.title}</Title>
      <Body>{strings.openInSafari.body}</Body>
      <Card>
        <Body selectable>{address}</Body>
      </Card>
    </Screen>
  );
}
