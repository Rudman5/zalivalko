import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { View } from 'react-native';

import { showDialog } from '@/components/dialog';
import { Body, Button, Card, ErrorText, Field, Row, Screen, TextButton, Title } from '@/components/ui';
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
    <Screen>
      <Title>{t.title}</Title>
      <Body muted>{t.body}</Body>

      {loadFailed && rooms === null ? (
        <>
          <ErrorText>{t.loadFailed}</ErrorText>
          <Button title={t.retry} variant="secondary" onPress={reload} />
        </>
      ) : rooms === null ? null : (
        <Card>
          {rooms.length === 0 ? <Body muted>{t.empty}</Body> : null}
          {rooms.map((room) =>
            editing?.id === room.id ? (
              <View key={room.id} style={{ gap: 8 }}>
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
              <Row key={room.id}>
                <View style={{ flex: 1, minWidth: 120 }}>
                  <Body>{room.name}</Body>
                </View>
                <TextButton
                  title={t.rename}
                  accessibilityLabel={`${t.rename} ${room.name}`}
                  onPress={() => {
                    setError(null);
                    setEditing({ id: room.id, name: room.name });
                  }}
                />
                <TextButton
                  title={t.delete}
                  accessibilityLabel={`${t.delete} ${room.name}`}
                  danger
                  onPress={() => confirmDelete(room)}
                />
              </Row>
            ),
          )}
        </Card>
      )}

      {error ? <ErrorText>{error}</ErrorText> : null}

      <Field
        label={t.newRoomLabel} // glossary-ok: the field's label, not a Plant's Name
        placeholder={t.newRoomPlaceholder}
        value={newName}
        onChangeText={setNewName}
        autoCapitalize="sentences"
        maxLength={60}
        returnKeyType="done"
        onSubmitEditing={add}
      />
      <Button title={t.add} busy={adding} onPress={add} />
      <Button title={t.back} variant="secondary" onPress={() => router.back()} />
    </Screen>
  );
}
