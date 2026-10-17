import Ionicons from '@expo/vector-icons/Ionicons';
import { router, Stack, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { Avatar } from '../../components/Avatar';
import { Button } from '../../components/Button';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { EmptyState } from '../../components/EmptyState';
import { SignInPrompt } from '../../components/SignInPrompt';
import { Cover } from '../../components/club/BookPicker';
import { ClubBookSheet } from '../../components/club/ClubBookSheet';
import { PollCard } from '../../components/club/PollCard';
import { PollSheet } from '../../components/club/PollSheet';
import { pageStyle, useIsWide } from '../../components/layout';
import { colors, serif, ui } from '../../components/theme';
import { useAuth } from '../../lib/auth';
import {
  castVote,
  clubBook,
  createPoll,
  deleteClub,
  deletePoll,
  endPoll,
  getClub,
  inviteToClub,
  joinClub,
  listMembers,
  listPolls,
  parseIsoDate,
  readingProgress,
  removeFromClub,
  setClubBook,
  shortDate,
  type Club,
  type ClubBook,
  type ClubMember,
  type Poll,
} from '../../lib/clubs';
import { listFriendships } from '../../lib/friends';
import { profileName } from '../../lib/profile';
import type { Profile } from '../../lib/types';

type Confirm =
  | { kind: 'remove'; member: ClubMember }
  | { kind: 'leave' }
  | { kind: 'delete' }
  | { kind: 'deletePoll'; poll: Poll };

const message = (e: unknown) => (e instanceof Error ? e.message : String(e));

export default function ClubScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { session } = useAuth();
  const userId = session?.user.id;
  const wide = useIsWide();
  const [club, setClub] = useState<Club | null>(null);
  const [members, setMembers] = useState<ClubMember[]>([]);
  const [polls, setPolls] = useState<Poll[]>([]);
  const [friends, setFriends] = useState<Profile[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [bookSheet, setBookSheet] = useState<{ book: ClubBook | null } | null>(null);
  const [pollSheet, setPollSheet] = useState(false);
  const [inviting, setInviting] = useState(false);
  const [confirm, setConfirm] = useState<Confirm | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirmError, setConfirmError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!userId || !id) return;
    try {
      const [found, people] = await Promise.all([getClub(id), listMembers(id)]);
      setClub(found);
      setMembers(people);
      const me = people.find((m) => m.user_id === userId);
      // Polls are for members; an invitation shows the club and who's in it.
      setPolls(me?.status === 'joined' ? await listPolls(id) : []);
      if (found?.owner_id === userId) {
        const rows = await listFriendships(userId);
        setFriends(rows.filter((r) => r.status === 'accepted').map((r) => r.friend));
      }
      setError(null);
    } catch (e) {
      setError(message(e));
    } finally {
      setLoaded(true);
    }
  }, [id, userId]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  if (!session || !userId) return <SignInPrompt what="your book clubs" title="Book club" />;
  if (!loaded) return <ActivityIndicator style={{ marginTop: 32 }} color={colors.primary} />;
  if (!club) {
    return (
      <View style={ui.screen}>
        <EmptyState
          icon="chatbubbles-outline"
          title="Club not found"
          text={error ?? 'It may have been deleted, or you are no longer a member.'}
        />
      </View>
    );
  }

  const isOwner = club.owner_id === userId;
  const me = members.find((m) => m.user_id === userId);
  const joined = me?.status === 'joined';
  const owner = members.find((m) => m.user_id === club.owner_id);
  const book = clubBook(club);
  const progress = readingProgress(club);
  const memberIds = new Set(members.map((m) => m.user_id));
  const invitable = friends.filter((f) => !memberIds.has(f.id));

  const run = (fn: () => Promise<unknown>) =>
    fn()
      .then(load)
      .catch((e) => setError(message(e)));

  const confirmed = async () => {
    if (!confirm) return;
    setBusy(true);
    setConfirmError(null);
    try {
      if (confirm.kind === 'remove') await removeFromClub(club.id, confirm.member.user_id);
      if (confirm.kind === 'leave') await removeFromClub(club.id, userId);
      if (confirm.kind === 'delete') await deleteClub(club.id);
      if (confirm.kind === 'deletePoll') await deletePoll(confirm.poll.id);
      setConfirm(null);
      if (confirm.kind === 'leave' || confirm.kind === 'delete') router.navigate('/clubs');
      else await load();
    } catch (e) {
      setConfirmError(message(e));
    } finally {
      setBusy(false);
    }
  };

  const dialog = (() => {
    switch (confirm?.kind) {
      case 'remove':
        return {
          title: `Remove ${profileName(confirm.member.profile)}?`,
          message:
            confirm.member.status === 'invited'
              ? 'Their invitation will be cancelled.'
              : `They'll leave ${club.name}. You can invite them again later.`,
          confirmLabel: 'Remove',
        };
      case 'leave':
        return { title: `Leave ${club.name}?`, message: 'You can rejoin if the owner invites you again.', confirmLabel: 'Leave' };
      case 'delete':
        return {
          title: `Delete ${club.name}?`,
          message: 'The club, its polls and votes are deleted for everyone. This can’t be undone.',
          confirmLabel: 'Delete club',
        };
      case 'deletePoll':
        return { title: 'Delete this poll?', message: 'Its votes are deleted too.', confirmLabel: 'Delete poll' };
      default:
        return null;
    }
  })();

  const bookCard = (
    <View style={[ui.card, styles.bookCard]}>
      <Text style={styles.cardLabel}>Reading now</Text>
      {book ? (
        <Pressable
          style={styles.book}
          disabled={!book.work_key}
          onPress={() =>
            router.push({
              pathname: '/work/[key]',
              params: { key: book.work_key!, title: book.title, authors: book.authors.join('|') },
            })
          }
          accessibilityRole="link"
          accessibilityHint="Shows editions you can add to your library"
        >
          <Cover url={book.cover_url} title={book.title} size="large" />
          <View style={styles.bookText}>
            <Text style={styles.bookTitle}>{book.title}</Text>
            {book.authors.length ? <Text style={ui.subtitle}>{book.authors.join(', ')}</Text> : null}
            <ReadingDates club={club} />
            {progress ? (
              <View style={styles.progressWrap}>
                <View style={styles.track}>
                  <View style={[styles.fill, { width: `${Math.round(progress.fraction * 100)}%` }]} />
                </View>
                <Text style={styles.progressLabel}>{progress.label}</Text>
              </View>
            ) : null}
            {book.work_key ? <Text style={styles.link}>Find an edition ›</Text> : null}
          </View>
        </Pressable>
      ) : (
        <Text style={ui.subtitle}>
          {isOwner ? 'Choose a book and how long everyone has to read it.' : 'The owner hasn’t chosen a book yet.'}
        </Text>
      )}
      {isOwner ? (
        <Button
          title={book ? 'Change book' : 'Choose a book'}
          variant={book ? 'secondary' : 'primary'}
          onPress={() => setBookSheet({ book: null })}
        />
      ) : null}
    </View>
  );

  const pollSection = joined ? (
    <View style={styles.section}>
      <View style={styles.sectionHeader}>
        <Text style={styles.sectionTitle}>Polls</Text>
        {isOwner ? (
          <Pressable onPress={() => setPollSheet(true)} accessibilityRole="button" style={styles.headerAction}>
            <Ionicons name="add" size={18} color={colors.primary} />
            <Text style={styles.link}>New poll</Text>
          </Pressable>
        ) : null}
      </View>
      {polls.length === 0 ? (
        <Text style={ui.subtitle}>
          {isOwner ? 'Start a poll with up to 5 books to let the club vote on what to read.' : 'No polls yet.'}
        </Text>
      ) : null}
      {polls.map((poll) => (
        <PollCard
          key={poll.id}
          poll={poll}
          userId={userId}
          isOwner={isOwner}
          onVote={async (optionId) => {
            await castVote(poll.id, optionId);
            setPolls(await listPolls(club.id));
          }}
          onUseWinner={(winner) => setBookSheet({ book: winner })}
          onEnd={() => run(() => endPoll(poll.id))}
          onDelete={() => setConfirm({ kind: 'deletePoll', poll })}
        />
      ))}
    </View>
  ) : null;

  const memberSection = (
    <View style={styles.section}>
      <View style={styles.sectionHeader}>
        <Text style={styles.sectionTitle}>Members</Text>
        {isOwner ? (
          <Pressable onPress={() => setInviting((v) => !v)} accessibilityRole="button" style={styles.headerAction}>
            <Ionicons name={inviting ? 'close' : 'person-add-outline'} size={16} color={colors.primary} />
            <Text style={styles.link}>{inviting ? 'Done' : 'Invite friends'}</Text>
          </Pressable>
        ) : null}
      </View>
      {inviting ? (
        <View style={[ui.card, styles.invites]}>
          {invitable.length === 0 ? (
            <Text style={ui.subtitle}>
              {friends.length === 0 ? 'Add friends on the Friends page to invite them.' : 'All your friends are in the club.'}
            </Text>
          ) : (
            invitable.map((f) => (
              <View key={f.id} style={styles.person}>
                <Avatar url={f.avatar_url} name={profileName(f)} size={32} />
                <Text style={[ui.body, { flex: 1 }]} numberOfLines={1}>
                  {profileName(f)}
                </Text>
                <Button title="Invite" onPress={() => run(() => inviteToClub(club.id, [f.id]))} />
              </View>
            ))
          )}
        </View>
      ) : null}
      {members.map((m) => (
        <View key={m.user_id} style={styles.person}>
          <Avatar url={m.profile.avatar_url} name={profileName(m.profile)} size={32} />
          <Text style={[ui.body, { flex: 1 }]} numberOfLines={1}>
            {m.user_id === userId ? 'You' : profileName(m.profile)}
          </Text>
          {m.user_id === club.owner_id ? <Text style={styles.tag}>Owner</Text> : null}
          {m.status === 'invited' ? <Text style={[styles.tag, styles.tagMuted]}>Invited</Text> : null}
          {isOwner && m.user_id !== userId ? (
            <Pressable
              onPress={() => setConfirm({ kind: 'remove', member: m })}
              accessibilityRole="button"
              accessibilityLabel={`Remove ${profileName(m.profile)}`}
              hitSlop={8}
            >
              <Ionicons name="close-circle-outline" size={20} color={colors.muted} />
            </Pressable>
          ) : null}
        </View>
      ))}
    </View>
  );

  return (
    <>
      <Stack.Screen options={{ title: club.name }} />
      <ScrollView style={ui.screen} contentContainerStyle={wide ? [pageStyle('regular', true), styles.wideContent] : ui.content}>
        {wide ? <Text style={styles.pageTitle}>{club.name}</Text> : null}
        {error ? <Text style={styles.error}>{error}</Text> : null}

        {me?.status === 'invited' ? (
          <View style={[ui.card, styles.inviteBanner]}>
            <Text style={ui.body}>
              {owner ? profileName(owner.profile) : 'A friend'} invited you to join {club.name}.
            </Text>
            <View style={styles.row}>
              <Button title="Join" onPress={() => run(() => joinClub(club.id, userId))} />
              <Button
                title="Decline"
                variant="secondary"
                onPress={() =>
                  removeFromClub(club.id, userId)
                    .then(() => router.navigate('/clubs'))
                    .catch((e) => setError(message(e)))
                }
              />
            </View>
          </View>
        ) : null}

        {wide ? (
          <View style={styles.columns}>
            <View style={styles.main}>
              {bookCard}
              {pollSection}
            </View>
            <View style={styles.aside}>{memberSection}</View>
          </View>
        ) : (
          <>
            {bookCard}
            {pollSection}
            {memberSection}
          </>
        )}

        {joined ? (
          <View style={styles.danger}>
            <Button
              title={isOwner ? 'Delete club' : 'Leave club'}
              variant="danger"
              onPress={() => setConfirm({ kind: isOwner ? 'delete' : 'leave' })}
            />
          </View>
        ) : null}
      </ScrollView>

      <ClubBookSheet
        visible={bookSheet !== null}
        initialBook={bookSheet?.book}
        onClose={() => setBookSheet(null)}
        onSave={async (picked, starts, ends) => {
          await setClubBook(club.id, picked, starts, ends);
          await load();
        }}
      />
      <PollSheet
        visible={pollSheet}
        onClose={() => setPollSheet(false)}
        onCreate={async (question, closesAt, books) => {
          await createPoll(club.id, question, closesAt, books);
          await load();
        }}
      />
      {dialog ? (
        <ConfirmDialog
          visible
          {...dialog}
          busy={busy}
          error={confirmError}
          onConfirm={confirmed}
          onCancel={() => {
            setConfirm(null);
            setConfirmError(null);
          }}
        />
      ) : null}
    </>
  );
}

function ReadingDates({ club }: { club: Club }) {
  const starts = club.reading_starts ? parseIsoDate(club.reading_starts) : null;
  const ends = club.reading_ends ? parseIsoDate(club.reading_ends) : null;
  if (!starts || !ends) return null;
  return (
    <Text style={styles.dates}>
      {shortDate(starts)} to {shortDate(ends)}
    </Text>
  );
}

const styles = StyleSheet.create({
  wideContent: { paddingTop: 36, paddingBottom: 48, gap: 16 },
  pageTitle: { fontFamily: serif, fontSize: 30, fontWeight: '600', color: colors.text },
  error: { color: colors.danger },
  row: { flexDirection: 'row', gap: 8 },
  inviteBanner: { gap: 10, borderColor: colors.brass, backgroundColor: colors.tint },
  columns: { flexDirection: 'row', alignItems: 'flex-start', gap: 32 },
  main: { flex: 3, gap: 16 },
  aside: { flex: 2 },
  bookCard: { gap: 12, padding: 16 },
  cardLabel: { fontSize: 12, fontWeight: '800', color: colors.muted, textTransform: 'uppercase', letterSpacing: 0.6 },
  book: { flexDirection: 'row', gap: 16 },
  bookText: { flex: 1, gap: 4 },
  bookTitle: { fontFamily: serif, fontSize: 20, fontWeight: '600', color: colors.text },
  dates: { fontSize: 14, color: colors.text, marginTop: 4 },
  progressWrap: { gap: 4, marginTop: 4 },
  track: { height: 6, borderRadius: 3, backgroundColor: colors.tint, overflow: 'hidden' },
  fill: { height: 6, borderRadius: 3, backgroundColor: colors.primary },
  progressLabel: { fontSize: 13, fontWeight: '600', color: colors.primary },
  link: { color: colors.primary, fontWeight: '600', fontSize: 15 },
  section: { gap: 10 },
  sectionHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 8 },
  sectionTitle: { fontSize: 17, fontWeight: '700', color: colors.text },
  headerAction: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingVertical: 4 },
  invites: { gap: 10 },
  person: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 40 },
  tag: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.primary,
    backgroundColor: colors.tint,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 8,
    overflow: 'hidden',
  },
  tagMuted: { color: colors.muted, backgroundColor: colors.border },
  danger: { marginTop: 24, alignSelf: 'flex-start' },
});
