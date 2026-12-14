import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { showDialog } from '@/components/dialog';
import { Body, Button, ErrorText, Field, Heading, IconButton, Row, Screen, TextButton, TopBar, useColors } from '@/components/ui';
import { createRoom, deleteRoom, listRooms, renameRoom, RoomError, type Room } from '@/data/rooms';
import { supabase } from '@/lib/supabase';
import { strings } from '@/strings';

const t = strings.rooms;

/** What to tell the Member when a change to a Room was refused. */
function messageFor(e: unknown): string {
  if (!(e instanceof RoomError)) return strings.householdErrors.network;
  if (e.reason === 'room_name_invalid') return t.nameRequired;
  if (e.reason === 'room_has_plants') return t.hasPlants(e.plantCount ?? 0);
  return t.gone;
}

function isValidName(name: string): boolean {
  const trimmed = name.trim();
  return trimmed.length >= 1 && trimmed.length <= 60;
}

// Lists the Household's Rooms. Any Member can add, rename and delete them.
export default function RoomsScreen() {
  const colors = useColors();
  const [rooms, setRooms] = useState<Room[] | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [newName, setNewName] = useState('');
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<{ id: string; name: string } | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(async () => {
    try {
      setRooms(await listRooms(supabase));
      setLoadFailed(false);
    } catch {
      setLoadFailed(true);
    }
  }, []);

  // Pick up Rooms other Members changed since the screen was last shown.
  useFocusEffect(
    useCallback(() => {
      reload();
    }, [reload]),
  );

  async function add() {
    if (!isValidName(newName)) return setError(t.nameRequired);
    setAdding(true);
    setError(null);
    try {
      await createRoom(supabase, newName);
      setNewName('');
    } catch (e) {
      setError(messageFor(e));
    }
    setAdding(false);
    await reload();
  }

  async function saveRename() {
    if (!editing) return;
    if (!isValidName(editing.name)) return setError(t.nameRequired);
    setSaving(true);
    setError(null);
    try {
      await renameRoom(supabase, editing.id, editing.name);
      setEditing(null);
    } catch (e) {
      setError(messageFor(e));
    }
    setSaving(false);
    await reload();
  }

  function confirmDelete(room: Room) {
    showDialog({
      title: t.confirmDeleteTitle(room.name),
      message: t.confirmDeleteBody,
      buttons: [
        { text: t.cancel, style: 'cancel' },
        { text: t.delete, style: 'destructive', onPress: () => remove(room) },
      ],
    });
  }

  async function remove(room: Room) {
    setError(null);
    try {
      await deleteRoom(supabase, room.id);
    } catch (e) {
      setError(`${room.name}: ${messageFor(e)}`);
    }
    await reload();
  }

  return (
    <Screen top={<TopBar heading={t.title} />}>
      <Body muted>{t.body}</Body>

      {loadFailed && rooms === null ? (
        <>
          <ErrorText>{t.loadFailed}</ErrorText>
          <Button title={t.retry} variant="secondary" onPress={reload} />
        </>
      ) : rooms === null ? null : (
        <View style={styles.section}>
          <Heading>{t.listHeading}</Heading>
          {rooms.length === 0 ? <Body muted>{t.empty}</Body> : null}
          <View>
            {rooms.map((room) =>
              editing?.id === room.id ? (
                <View key={room.id} style={[styles.editing, { borderColor: colors.border }]}>
                  <Field
                    label={t.nameLabel(room.name)}
                    value={editing.name}
                    onChangeText={(name) => setEditing({ id: room.id, name })}
                    autoCapitalize="sentences"
                    autoFocus
                    maxLength={60}
                    returnKeyType="done"
                    onSubmitEditing={saveRename}
                  />
                  <Row>
                    <View style={{ flex: 1 }} />
                    <TextButton title={t.cancel} onPress={() => setEditing(null)} />
                    <TextButton title={saving ? '…' : t.save} onPress={saveRename} />
                  </Row>
                </View>
              ) : (
                <View key={room.id} style={[styles.room, { borderColor: colors.border }]}>
                  <Text style={[styles.roomName, { color: colors.text }]} numberOfLines={2}>
                    {room.name}
                  </Text>
                  <IconButton
                    icon="create-outline"
                    label={`${t.rename} ${room.name}`}
                    onPress={() => {
                      setError(null);
                      setEditing({ id: room.id, name: room.name });
                    }}
                  />
                  <IconButton
                    icon="trash-outline"
                    label={`${t.delete} ${room.name}`}
                    danger
                    onPress={() => confirmDelete(room)}
                  />
                </View>
              ),
            )}
          </View>
        </View>
      )}

      {error ? <ErrorText>{error}</ErrorText> : null}

      <Heading>{t.addHeading}</Heading>
      <Field
        label={t.newRoomLabel} // glossary-ok: the field's label, not a Plant's Name
        value={newName}
        onChangeText={setNewName}
        autoCapitalize="sentences"
        maxLength={60}
        returnKeyType="done"
        onSubmitEditing={add}
      />
      <Button title={t.add} busy={adding} onPress={add} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  section: { gap: 4 },
  room: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 60, borderBottomWidth: StyleSheet.hairlineWidth },
  roomName: { flex: 1, fontSize: 17, fontWeight: '600' },
  editing: { gap: 8, paddingVertical: 12, borderBottomWidth: StyleSheet.hairlineWidth },
});
