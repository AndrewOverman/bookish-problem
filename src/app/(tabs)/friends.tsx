import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';

import { Button } from '../../components/Button';
import { SignInPrompt } from '../../components/SignInPrompt';
import { pageStyle, PageHeader, useIsWide } from '../../components/layout';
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
  const wide = useIsWide();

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

  const people = (
    <>
      {incoming.length > 0 && <Text style={styles.section}>Friend requests</Text>}
      {incoming.map((r) => (
        <View key={r.id} style={[ui.card, styles.row]}>
          <Avatar profile={r.friend} />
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
          <Avatar profile={r.friend} />
          <Text style={[ui.body, { flex: 1 }]}>{displayName(r.friend)}</Text>
          <Text style={{ color: colors.primary }}>View library ›</Text>
        </Pressable>
      ))}

      {outgoing.length > 0 && <Text style={styles.section}>Sent requests</Text>}
      {outgoing.map((r) => (
        <View key={r.id} style={[ui.card, styles.row]}>
          <Avatar profile={r.friend} />
          <Text style={[ui.body, { flex: 1 }]}>{displayName(r.friend)}</Text>
          <Button title="Cancel" variant="secondary" onPress={run(() => removeFriendship(r.id))} />
        </View>
      ))}
    </>
  );

  const finder = (
    <>
      <Text style={[styles.section, wide && { marginTop: 0 }]}>Find friends</Text>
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
        <View key={p.id} style={[wide ? styles.foundRow : ui.card, styles.row]}>
          <Avatar profile={p} />
          <Text style={[ui.body, { flex: 1 }]} numberOfLines={1}>
            {displayName(p)} <Text style={{ color: colors.muted }}>@{p.username}</Text>
          </Text>
          {knownIds.has(p.id) ? (
            <Text style={ui.subtitle}>Added</Text>
          ) : (
            <Button title="Add" onPress={run(() => sendFriendRequest(userId, p.id))} />
          )}
        </View>
      ))}
    </>
  );

  // Wide screens sign out from the sidebar.
  const signOut = wide ? null : (
    <View style={{ marginTop: 24 }}>
      <Button title="Sign out" variant="secondary" onPress={() => supabase.auth.signOut()} />
    </View>
  );

  return (
    <ScrollView style={ui.screen} contentContainerStyle={wide ? [pageStyle('wide', true), styles.wideContent] : ui.content}>
      <PageHeader title="Friends" subtitle="See what your friends are reading and what's on their wishlists." />
      {error && <Text style={{ color: colors.danger }}>{error}</Text>}
      {wide ? (
        // Wide screens: your people on the left, finding new ones in a panel on the right.
        <View style={styles.columns}>
          <View style={styles.main}>{people}</View>
          <View style={[ui.card, styles.aside]}>{finder}</View>
        </View>
      ) : (
        <>
          {people}
          {finder}
          {signOut}
        </>
      )}
    </ScrollView>
  );
}

/** Initials in a warm circle; friends don't have photos yet. */
function Avatar({ profile }: { profile: Profile }) {
  const initials = displayName(profile)
    .replace('@', '')
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() ?? '')
    .join('');
  return (
    <View style={styles.avatar}>
      <Text style={styles.avatarText}>{initials}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  section: { fontSize: 17, fontWeight: '700', color: colors.text, marginTop: 8 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  avatar: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#F3E6DE',
    marginRight: 4,
  },
  avatarText: { color: colors.primary, fontWeight: '700', fontSize: 14 },
  wideContent: { paddingBottom: 48, gap: 12 },
  // Same left edge as the other pages, but rows stop short of a very wide window.
  columns: { flexDirection: 'row', alignItems: 'flex-start', gap: 32, maxWidth: 1040 },
  main: { flex: 3, gap: 12 },
  aside: { flex: 2, gap: 12, padding: 20 },
  foundRow: { paddingVertical: 6 },
});
