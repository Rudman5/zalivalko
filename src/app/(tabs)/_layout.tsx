import Ionicons from '@expo/vector-icons/Ionicons';
import { Tabs } from 'expo-router/js-tabs';
import type { ComponentProps } from 'react';
import type { ColorValue } from 'react-native';

import { accent, useColors } from '@/components/ui';
import { strings } from '@/strings';

type IconName = ComponentProps<typeof Ionicons>['name'];

/** The Agenda, the Plants overview and Settings, along the bottom. */
export default function TabsLayout() {
  const colors = useColors();
  const icon = (selected: IconName, other: IconName) =>
    function TabIcon({ focused, color, size }: { focused: boolean; color: ColorValue; size: number }) {
      return <Ionicons name={focused ? selected : other} color={color as string} size={size} />;
    };
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: accent,
        tabBarInactiveTintColor: colors.muted,
        tabBarStyle: { backgroundColor: colors.field, borderTopColor: colors.border },
        sceneStyle: { backgroundColor: colors.background },
      }}>
      <Tabs.Screen name="index" options={{ title: strings.tabs.agenda, tabBarIcon: icon('calendar', 'calendar-outline') }} />
      <Tabs.Screen name="plants" options={{ title: strings.tabs.plants, tabBarIcon: icon('leaf', 'leaf-outline') }} />
      <Tabs.Screen name="settings" options={{ title: strings.tabs.settings, tabBarIcon: icon('settings', 'settings-outline') }} />
    </Tabs>
  );
}
