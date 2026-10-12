import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';

import { Button } from '../../components/Button';
import { SignInPrompt } from '../../components/SignInPrompt';
import { colors, ui } from '../../components/theme';
import { useAuth } from '../../lib/auth';
import {
  acceptFriendRequest,
  findProfiles,
  listFriendships,
  removeFriendship,
  sendFriendRequest,
  type FriendRow,
} from '../../lib/friends';
import { supabase } from '../../lib/supabase';
import type { Profile } from '../../lib/types';

const displayName = (p: Profile) => p.display_name || `@${p.username}`;

export default function FriendsScreen() {
  const { session } = useAuth();
  const userId = session?.user.id;
  const [rows, setRows] = useState<FriendRow[]>([]);
  const [query, setQuery] = useState('');
  const [found, setFound] = useState<Profile[]>([]);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!userId) return;
    try {
      setRows(await listFriendships(userId));
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }, [userId]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  if (!session || !userId) return <SignInPrompt what="your friends" />;

  const run = (fn: () => Promise<void>) => () =>
    fn()
      .then(load)
      .catch((e) => setError(e instanceof Error ? e.message : String(e)));

  const friends = rows.filter((r) => r.status === 'accepted');
  const incoming = rows.filter((r) => r.status === 'pending' && r.incoming);
  const outgoing = rows.filter((r) => r.status === 'pending' && !r.incoming);
  const knownIds = new Set(rows.map((r) => r.friend.id));

  return (
    <ScrollView style={ui.screen} contentContainerStyle={ui.content}>
      {error && <Text style={{ color: colors.danger }}>{error}</Text>}

      {incoming.length > 0 && <Text style={styles.section}>Friend requests</Text>}
      {incoming.map((r) => (
        <View key={r.id} style={[ui.card, styles.row]}>
          <Text style={[ui.body, { flex: 1 }]}>{displayName(r.friend)}</Text>
          <Button title="Accept" onPress={run(() => acceptFriendRequest(r.id))} />
          <Button title="Decline" variant="secondary" onPress={run(() => removeFriendship(r.id))} />
        </View>
      ))}

      <Text style={styles.section}>Friends</Text>
      {friends.length === 0 && <Text style={ui.subtitle}>No friends yet. Find people by username below.</Text>}
      {friends.map((r) => (
        <Pressable
          key={r.id}
          style={[ui.card, styles.row]}
          onPress={() => router.push({ pathname: '/friend/[id]', params: { id: r.friend.id } })}
        >
          <Text style={[ui.body, { flex: 1 }]}>{displayName(r.friend)}</Text>
          <Text style={{ color: colors.primary }}>View library ›</Text>
        </Pressable>
      ))}

      {outgoing.length > 0 && <Text style={styles.section}>Sent requests</Text>}
      {outgoing.map((r) => (
        <View key={r.id} style={[ui.card, styles.row]}>
          <Text style={[ui.body, { flex: 1 }]}>{displayName(r.friend)}</Text>
          <Button title="Cancel" variant="secondary" onPress={run(() => removeFriendship(r.id))} />
        </View>
      ))}

      <Text style={styles.section}>Find friends</Text>
      <TextInput
        style={ui.input}
        placeholder="Search by username"
        placeholderTextColor={colors.muted}
        autoCapitalize="none"
        value={query}
        onChangeText={setQuery}
        onSubmitEditing={run(async () => setFound(await findProfiles(query, userId)))}
        returnKeyType="search"
      />
      {found.map((p) => (
        <View key={p.id} style={[ui.card, styles.row]}>
          <Text style={[ui.body, { flex: 1 }]}>
            {displayName(p)} <Text style={{ color: colors.muted }}>@{p.username}</Text>
          </Text>
          {knownIds.has(p.id) ? (
            <Text style={ui.subtitle}>Added</Text>
          ) : (
            <Button title="Add" onPress={run(() => sendFriendRequest(userId, p.id))} />
          )}
        </View>
      ))}

      <View style={{ marginTop: 24 }}>
        <Button title="Sign out" variant="secondary" onPress={() => supabase.auth.signOut()} />
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  section: { fontSize: 17, fontWeight: '700', color: colors.text, marginTop: 8 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
});
