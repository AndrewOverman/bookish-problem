import Ionicons from '@expo/vector-icons/Ionicons';
import { router, useFocusEffect, useNavigation } from 'expo-router';
import { useCallback, useLayoutEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';

import { Button } from '../../components/Button';
import { EmptyState } from '../../components/EmptyState';
import { SignInPrompt } from '../../components/SignInPrompt';
import { Cover } from '../../components/club/BookPicker';
import { PageHeader, useIsWide, usePageStyle } from '../../components/layout';
import { Sheet } from '../../components/Sheet';
import { PlusUpsell } from '../../components/PlusUpsell';
import { colors, typeScale, ui } from '../../components/theme';
import { useAuth } from '../../lib/auth';
import { refreshClubAlerts, useClubAlerts } from '../../lib/clubAlerts';
import {
  createClub,
  joinClub,
  listMyClubs,
  MAX_CLUB_NAME,
  pollClosingLabel,
  readingProgress,
  removeFromClub,
  type MyClub,
} from '../../lib/clubs';
import { friendlyError } from '../../lib/errors';
import { listFriendships } from '../../lib/friends';
import { FREE_LIMITS, usePlan } from '../../lib/plus';
import { profileName } from '../../lib/profile';

const openClub = (id: string) => router.push({ pathname: '/club/[id]', params: { id } });

export default function ClubsScreen() {
  const { session } = useAuth();
  const userId = session?.user.id;
  const wide = useIsWide();
  const page = usePageStyle('regular');
  const [rows, setRows] = useState<MyClub[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [name, setName] = useState('');
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [starting, setStarting] = useState(false);
  // Clubs are read with friends, so someone with none is pointed to Friends first. Null until known.
  const [hasFriends, setHasFriends] = useState<boolean | null>(null);
  const pollAlerts = useClubAlerts(userId).filter((a) => a.kind === 'poll');
  const navigation = useNavigation();

  // Phones put "New club" in the navigation bar; wide screens put it beside the page title.
  useLayoutEffect(() => {
    navigation.setOptions({
      headerRight:
        wide || !userId
          ? undefined
          : () => (
              <Pressable
                onPress={() => setStarting(true)}
                accessibilityRole="button"
                accessibilityLabel="New club"
                hitSlop={8}
                style={styles.headerButton}
              >
                <Ionicons name="add" size={26} color={colors.primary} />
              </Pressable>
            ),
    });
  }, [navigation, wide, userId]);
  const { unlocked } = usePlan(userId);

  const load = useCallback(async () => {
    if (!userId) return;
    try {
      const [clubRows, friendships] = await Promise.all([listMyClubs(userId), listFriendships(userId).catch(() => null)]);
      setRows(clubRows);
      setHasFriends(friendships ? friendships.some((f) => f.status === 'accepted') : null);
      setError(null);
      refreshClubAlerts(userId);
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

  if (!session || !userId) return <SignInPrompt what="your book clubs" title="Book clubs" />;

  const create = async () => {
    const trimmed = name.trim();
    if (!trimmed) return;
    setCreating(true);
    try {
      const club = await createClub(trimmed);
      setName('');
      setError(null);
      setStarting(false);
      openClub(club.id);
    } catch (e) {
      setError(friendlyError(e));
    } finally {
      setCreating(false);
    }
  };

  const run = (fn: () => Promise<void>) => () =>
    fn()
      .then(load)
      .catch((e) => setError(friendlyError(e)));

  const invites = rows.filter((r) => r.status === 'invited');
  const clubs = rows.filter((r) => r.status === 'joined');
  // The free plan starts one club; joining others is always free.
  const atFreeLimit = !unlocked && clubs.filter((r) => r.club.owner_id === userId).length >= FREE_LIMITS.clubsOwned;

  return (
    <ScrollView style={ui.screen} contentContainerStyle={wide ? [page, styles.wideContent] : ui.content}>
      <PageHeader
        title="Book clubs"
        subtitle="Read a book together with friends, and vote on what's next."
        right={<Button title="New club" onPress={() => setStarting(true)} />}
      />
      {error ? <Text style={styles.error}>{error}</Text> : null}

      {pollAlerts.length > 0 && <Text style={styles.section}>Waiting for your vote</Text>}
      {pollAlerts.map((alert) =>
        alert.kind === 'poll' ? (
          <Pressable
            key={alert.pollId}
            onPress={() => openClub(alert.clubId)}
            accessibilityRole="link"
            style={({ pressed }) => [ui.card, styles.alert, pressed && { opacity: 0.7 }]}
          >
            <Ionicons name="time-outline" size={20} color={colors.primary} />
            <View style={styles.clubText}>
              <Text style={styles.name} numberOfLines={1}>
                {alert.question}
              </Text>
              <Text style={ui.subtitle} numberOfLines={1}>
                {alert.clubName} · {pollClosingLabel({ closes_at: alert.closesAt })}
              </Text>
            </View>
            <Text style={styles.vote}>Vote</Text>
          </Pressable>
        ) : null,
      )}

      {invites.length > 0 && <Text style={styles.section}>Invitations</Text>}
      {invites.map(({ club }) => (
        <View key={club.id} style={[ui.card, styles.invite]}>
          <Pressable style={styles.inviteText} onPress={() => openClub(club.id)} accessibilityRole="link">
            <Text style={styles.name}>{club.name}</Text>
            <Text style={ui.subtitle}>
              {profileName(club.owner)} invited you{club.book_title ? ` · Reading ${club.book_title}` : ''}
            </Text>
          </Pressable>
          <View style={styles.inviteButtons}>
            <Button title="Join" onPress={run(() => joinClub(club.id, userId))} />
            <Button title="Decline" variant="secondary" onPress={run(() => removeFromClub(club.id, userId))} />
          </View>
        </View>
      ))}

      <Text style={styles.section}>Your clubs</Text>
      {loaded && clubs.length === 0 ? (
        hasFriends === false ? (
          <EmptyState
            icon="chatbubbles-outline"
            title="No book clubs yet"
            text="Clubs are for reading with friends. Add a friend first, then start a club and choose a book together."
            action={{ label: 'Find friends', onPress: () => router.navigate('/friends') }}
          />
        ) : (
          <EmptyState
            icon="chatbubbles-outline"
            title="No book clubs yet"
            text={`Tap ${wide ? 'New club' : '+'} to start one, then invite friends and choose a book to read together.`}
          />
        )
      ) : null}
      <View style={wide ? styles.grid : styles.list}>
        {clubs.map(({ club }) => {
          const progress = readingProgress(club);
          return (
            <Pressable
              key={club.id}
              onPress={() => openClub(club.id)}
              accessibilityRole="link"
              accessibilityLabel={club.name}
              style={({ pressed }) => [ui.card, styles.club, wide && styles.clubWide, pressed && { opacity: 0.7 }]}
            >
              {club.book_title ? (
                <Cover url={club.book_cover_url} title={club.book_title} />
              ) : (
                <View style={styles.noBook}>
                  <Ionicons name="book-outline" size={20} color={colors.muted} />
                </View>
              )}
              <View style={styles.clubText}>
                <Text style={styles.name} numberOfLines={1}>
                  {club.name}
                </Text>
                <Text style={ui.subtitle} numberOfLines={1}>
                  {club.book_title ?? 'No book chosen yet'}
                </Text>
                {progress ? <Text style={styles.progress}>{progress.label}</Text> : null}
              </View>
              <Ionicons name="chevron-forward" size={18} color={colors.muted} />
            </Pressable>
          );
        })}
      </View>

      <Sheet
        visible={starting}
        title="Start a book club"
        onClose={() => setStarting(false)}
        footer={atFreeLimit ? undefined : <Button title="Create club" onPress={create} disabled={!name.trim()} loading={creating} />}
      >
        {atFreeLimit ? (
          <PlusUpsell
            title="Start another club with Plus"
            text="The free plan lets you run one club. With Plus you can start as many as you like; joining clubs stays free."
          />
        ) : (
          <TextInput
            style={ui.input}
            value={name}
            onChangeText={setName}
            onSubmitEditing={create}
            placeholder="Club name, like Tuesday Readers"
            placeholderTextColor={colors.muted}
            maxLength={MAX_CLUB_NAME}
            returnKeyType="done"
            accessibilityLabel="Club name"
            autoFocus
          />
        )}
        {error ? <Text style={styles.error}>{error}</Text> : null}
      </Sheet>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  wideContent: { paddingBottom: 48, gap: 12 },
  section: { fontSize: typeScale.item, fontWeight: '700', color: colors.text, marginTop: 8 },
  error: { color: colors.danger },
  invite: { gap: 10 },
  inviteText: { gap: 2 },
  inviteButtons: { flexDirection: 'row', gap: 8 },
  name: { fontSize: typeScale.item, fontWeight: '700', color: colors.text },
  list: { gap: 12 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  club: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  clubWide: { flexBasis: 360, flexGrow: 1 },
  clubText: { flex: 1, gap: 2 },
  progress: { fontSize: typeScale.fine, fontWeight: '600', color: colors.primary },
  alert: { flexDirection: 'row', alignItems: 'center', gap: 12, borderColor: colors.brass, backgroundColor: colors.tint },
  vote: { color: colors.primary, fontWeight: '700', fontSize: typeScale.body },
  noBook: {
    width: 36,
    height: 54,
    borderRadius: 3,
    backgroundColor: colors.tint,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerButton: { paddingHorizontal: 12 },
});
