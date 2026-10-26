import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';

import { Avatar as Picture } from '../../components/Avatar';
import { Button } from '../../components/Button';
import { SignInPrompt } from '../../components/SignInPrompt';
import { pageStyle, PageHeader, useIsWide } from '../../components/layout';
import { colors, typeScale, ui } from '../../components/theme';
import { useAuth } from '../../lib/auth';
import { friendlyError } from '../../lib/errors';
import {
  acceptFriendRequest,
  findProfiles,
  listFriendships,
  removeFriendship,
  sendFriendRequest,
  type FriendRow,
} from '../../lib/friends';
import { shareInvite } from '../../lib/invite';
import { profileName, useMyProfile } from '../../lib/profile';
import type { Profile } from '../../lib/types';

const displayName = (p: Profile) => p.display_name || `@${p.username}`;

export default function FriendsScreen() {
  const { session } = useAuth();
  const userId = session?.user.id;
  const [rows, setRows] = useState<FriendRow[]>([]);
  const [query, setQuery] = useState('');
  const [found, setFound] = useState<Profile[]>([]);
  // What the last finished search was for, so an empty result can say nobody matched.
  const [searchedFor, setSearchedFor] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [inviteNote, setInviteNote] = useState<string | null>(null);
  const wide = useIsWide();
  const me = useMyProfile(userId);

  const load = useCallback(async () => {
    if (!userId) return;
    try {
      setRows(await listFriendships(userId));
    } catch (e) {
      setError(friendlyError(e));
    } finally {
      setLoaded(true);
    }
  }, [userId]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  if (!session || !userId) return <SignInPrompt what="your friends" title="Friends" />;

  const run = (fn: () => Promise<void>) => () =>
    fn()
      .then(() => {
        setError(null);
        return load();
      })
      .catch((e) => setError(friendlyError(e)));

  const find = () => {
    const q = query.trim();
    // A blank search would list everyone, so it does nothing.
    if (!q) return;
    run(async () => {
      setFound(await findProfiles(q, userId));
      setSearchedFor(q);
    })();
  };

  const invite = () => {
    setInviteNote(null);
    shareInvite(userId, me ? profileName(me) : 'A friend')
      .then((how) => setInviteNote(how === 'copied' ? 'Invite link copied. Paste it in a message to a friend.' : null))
      .catch(() => setInviteNote("Couldn't share the link. Please try again."));
  };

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
      {loaded && friends.length === 0 && (
        <Text style={ui.subtitle}>
          No friends yet. Find people by name {wide ? 'on the right' : 'below'}, or invite someone who isn’t on Bookish
          Problem yet.
        </Text>
      )}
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
        placeholder="Search by name or username"
        placeholderTextColor={colors.muted}
        autoCapitalize="none"
        value={query}
        onChangeText={setQuery}
        onSubmitEditing={find}
        returnKeyType="search"
        accessibilityLabel="Search by name or username"
      />
      <Button title="Search" variant="secondary" onPress={find} disabled={!query.trim()} />
      {searchedFor && found.length === 0 ? <Text style={ui.subtitle}>No one found for “{searchedFor}”.</Text> : null}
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
      <View style={styles.inviteBox}>
        <Text style={ui.subtitle}>Not on Bookish Problem yet? Send them a link that adds you as a friend.</Text>
        <Button title="Invite a friend" onPress={invite} />
        {inviteNote ? (
          <Text style={ui.subtitle} accessibilityLiveRegion="polite">
            {inviteNote}
          </Text>
        ) : null}
      </View>
    </>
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
        </>
      )}
    </ScrollView>
  );
}

/** Their profile picture, or the first letter of their name when they haven't added one. */
function Avatar({ profile }: { profile: Profile }) {
  return (
    <View style={styles.avatar}>
      <Picture url={profile.avatar_url} name={displayName(profile)} size={36} />
    </View>
  );
}

const styles = StyleSheet.create({
  section: { fontSize: typeScale.item, fontWeight: '700', color: colors.text, marginTop: 8 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  avatar: { marginRight: 4 },
  wideContent: { paddingBottom: 48, gap: 12 },
  // Same left edge as the other pages, but rows stop short of a very wide window.
  columns: { flexDirection: 'row', alignItems: 'flex-start', gap: 32, maxWidth: 1040 },
  main: { flex: 3, gap: 12 },
  aside: { flex: 2, gap: 12, padding: 20 },
  foundRow: { paddingVertical: 6 },
  inviteBox: { gap: 8, marginTop: 12 },
});
