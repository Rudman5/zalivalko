import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';

import { Ionicons } from '@/components/icons';
import { accent, Body, Button, ErrorText, Screen, TopBar, useColors } from '@/components/ui';
import { listMyHouseholds, switchHousehold, type MyHousehold } from '@/data/households';
import { useMyHousehold } from '@/households/my-household';
import { supabase } from '@/lib/supabase';
import { strings } from '@/strings';

const t = strings.households;

/** The person's Households: open another, or create or join one more. */
export default function HouseholdsScreen() {
  const colors = useColors();
  const { refresh } = useMyHousehold();
  const [households, setHouseholds] = useState<MyHousehold[] | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const [opening, setOpening] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setHouseholds(await listMyHouseholds(supabase));
      setFailure(null);
    } catch {
      setFailure(t.loadFailed);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  async function open(household: MyHousehold) {
    setOpening(household.id);
    setFailure(null);
    try {
      await switchHousehold(supabase, household.id);
      await refresh();
      router.dismissTo('/');
    } catch {
      setOpening(null);
      setFailure(t.switchFailed);
    }
  }

  return (
    <Screen top={<TopBar heading={t.title} />}>
      <Body muted>{t.body}</Body>
      {households ? (
        <View style={[styles.list, { borderColor: colors.border, backgroundColor: colors.field }]}>
          {households.map((household, i) => (
            <Pressable
              key={household.id}
              accessibilityRole="button"
              accessibilityState={{ selected: household.open, busy: opening === household.id }}
              accessibilityLabel={household.open ? t.openLabel(household.name) : t.switchTo(household.name)}
              disabled={household.open || opening !== null}
              onPress={() => open(household)}
              style={({ pressed }) => [
                styles.row,
                i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
                pressed && { backgroundColor: colors.chip },
              ]}>
              <Text style={[styles.name, { color: colors.text }]} numberOfLines={1}>
                {household.name}
              </Text>
              {opening === household.id ? (
                <ActivityIndicator color={colors.muted} />
              ) : household.open ? (
                <View style={styles.open}>
                  <Text style={[styles.openText, { color: accent }]}>{t.open}</Text>
                  <Ionicons name="checkmark-circle" size={20} color={accent} />
                </View>
              ) : (
                <Ionicons name="swap-horizontal" size={20} color={colors.muted} />
              )}
            </Pressable>
          ))}
        </View>
      ) : null}
      {failure ? (
        <>
          <ErrorText>{failure}</ErrorText>
          {households === null ? <Button title={t.retry} variant="secondary" onPress={load} /> : null}
        </>
      ) : null}
      <Button title={t.create} variant="secondary" onPress={() => router.push('/create-household')} />
      <Button title={t.join} variant="secondary" onPress={() => router.push('/join-household')} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  list: { borderWidth: 1, borderRadius: 10, overflow: 'hidden' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 14, minHeight: 56 },
  name: { flex: 1, fontSize: 17, fontWeight: '600' },
  open: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  openText: { fontSize: 14, fontWeight: '600' },
});
