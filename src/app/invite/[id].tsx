import { router, Stack, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, View } from 'react-native';

import { Avatar } from '../../components/Avatar';
import { Button } from '../../components/Button';
import { DetailHeader, useDetailNav, usePageStyle, type ParentPage } from '../../components/layout';
import { SignInPrompt } from '../../components/SignInPrompt';
import { colors, ui } from '../../components/theme';
import { useAuth } from '../../lib/auth';
import { friendlyError } from '../../lib/errors';
import { acceptFriendRequest, getProfile, listFriendships, sendFriendRequest, type FriendRow } from '../../lib/friends';
import { profileName } from '../../lib/profile';
import type { Profile } from '../../lib/types';

const FRIENDS: ParentPage = { label: 'Friends', href: '/friends' };

/** Where an "Invite a friend" link lands: the person who sent it, and a button to add them. */
export default function InviteScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { session } = useAuth();
  const userId = session?.user.id;
  const page = usePageStyle('narrow');
  useDetailNav(FRIENDS);
  // Undefined while loading; null when the link doesn't match anyone.
  const [inviter, setInviter] = useState<Profile | null | undefined>(undefined);
  const [friendship, setFriendship] = useState<FriendRow | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!userId) return;
    try {
      const [profile, rows] = await Promise.all([getProfile(id), listFriendships(userId)]);
      setInviter(profile);
      setFriendship(rows.find((r) => r.friend.id === id) ?? null);
    } catch (e) {
      setError(friendlyError(e));
      setInviter(null);
    }
  }, [id, userId]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  if (!session || !userId) return <SignInPrompt what="this friend invite" title="Friend invite" />;

  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await fn();
      await load();
    } catch (e) {
      setError(friendlyError(e));
    } finally {
      setBusy(false);
    }
  };

  const name = inviter ? profileName(inviter) : '';
  let body;
  if (inviter === undefined && !error) {
    body = <ActivityIndicator color={colors.primary} />;
  } else if (!inviter) {
    body = <Text style={ui.body}>This invite link doesn’t match anyone. Ask your friend to send it again.</Text>;
  } else if (id === userId) {
    body = <Text style={ui.body}>This is your own invite link. Send it to a friend so they can add you.</Text>;
  } else if (friendship?.status === 'accepted') {
    body = (
      <>
        <Text style={ui.body}>You and {name} are already friends.</Text>
        <Button title={`See ${name}’s library`} onPress={() => router.replace({ pathname: '/friend/[id]', params: { id } })} />
      </>
    );
  } else if (friendship?.incoming) {
    body = (
      <>
        <Text style={ui.body}>{name} sent you a friend request.</Text>
        <Button title="Accept" onPress={() => run(() => acceptFriendRequest(friendship.id))} loading={busy} />
      </>
    );
  } else if (friendship) {
    body = <Text style={ui.body}>Request sent. You’ll be friends once {name} accepts it.</Text>;
  } else {
    body = (
      <>
        <Text style={ui.body}>
          {name} invited you to be friends on Bookish Problem. Friends see each other’s libraries, wishlists and reading.
        </Text>
        <Button title={`Add ${name} as a friend`} onPress={() => run(() => sendFriendRequest(userId, id))} loading={busy} />
      </>
    );
  }

  return (
    <ScrollView style={ui.screen} contentContainerStyle={[ui.content, page]}>
      <Stack.Screen options={{ title: 'Friend invite' }} />
      <DetailHeader title="Friend invite" parent={FRIENDS} />
      <View style={[ui.card, styles.card]}>
        {inviter ? (
          <View style={styles.who}>
            <Avatar url={inviter.avatar_url} name={name} size={56} />
            <View style={{ flex: 1 }}>
              <Text style={ui.title}>{name}</Text>
              <Text style={ui.subtitle}>@{inviter.username}</Text>
            </View>
          </View>
        ) : null}
        {body}
        {error ? <Text style={{ color: colors.danger }}>{error}</Text> : null}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  card: { gap: 16, padding: 20 },
  who: { flexDirection: 'row', alignItems: 'center', gap: 14 },
});
