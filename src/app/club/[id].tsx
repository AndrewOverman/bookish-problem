import Ionicons from '@expo/vector-icons/Ionicons';
import { router, Stack, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Switch, Text, View } from 'react-native';

import { Avatar } from '../../components/Avatar';
import { Button } from '../../components/Button';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { KeyboardScroll } from '../../components/KeyboardScroll';
import { EmptyState } from '../../components/EmptyState';
import { SignInPrompt } from '../../components/SignInPrompt';
import { Cover } from '../../components/club/BookPicker';
import { CheckIn } from '../../components/club/CheckIn';
import { ClubBookSheet } from '../../components/club/ClubBookSheet';
import { Discussion } from '../../components/club/Discussion';
import { MeetingSheet } from '../../components/club/MeetingSheet';
import { PollCard } from '../../components/club/PollCard';
import { PollSheet } from '../../components/club/PollSheet';
import { AverageRating, StarRating } from '../../components/club/StarRating';
import { DetailHeader, useDetailNav, useIsWide, usePageStyle, type ParentPage } from '../../components/layout';
import { colors, fonts, radius, typeScale, ui } from '../../components/theme';
import { useAuth } from '../../lib/auth';
import { refreshClubAlerts } from '../../lib/clubAlerts';
import {
  addClubBookToLibrary,
  addPost,
  averageRating,
  castVote,
  clubBook,
  createPoll,
  deleteClub,
  deletePoll,
  deletePost,
  endPoll,
  getClub,
  inviteToClub,
  isReadingOver,
  joinClub,
  listMembers,
  listPastBooks,
  listPolls,
  listPosts,
  listProgress,
  listRatings,
  meetingLabel,
  parseIsoDate,
  rateClubBook,
  readingProgress,
  removeFromClub,
  setAutoAdd,
  setClubBook,
  setMeeting,
  setProgress,
  shortDate,
  type Club,
  type ClubBook,
  type ClubMember,
  type PastBook,
  type Poll,
  type Post,
  type Progress,
  type Rating,
} from '../../lib/clubs';
import { friendlyError } from '../../lib/errors';
import { listFriendships } from '../../lib/friends';
import { profileName } from '../../lib/profile';
import type { Profile } from '../../lib/types';

type Confirm =
  | { kind: 'remove'; member: ClubMember }
  | { kind: 'leave' }
  | { kind: 'delete' }
  | { kind: 'deletePoll'; poll: Poll }
  | { kind: 'deletePost'; post: Post };

const message = (e: unknown) => friendlyError(e);

/** Where the back button goes after opening a club from a link. */
const CLUBS: ParentPage = { label: 'Book clubs', href: '/clubs' };

export default function ClubScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { session } = useAuth();
  const userId = session?.user.id;
  const wide = useIsWide();
  const page = usePageStyle('regular');
  useDetailNav(CLUBS);
  const [club, setClub] = useState<Club | null>(null);
  const [members, setMembers] = useState<ClubMember[]>([]);
  const [polls, setPolls] = useState<Poll[]>([]);
  const [posts, setPosts] = useState<Post[]>([]);
  const [checkIns, setProgressRows] = useState<Progress[]>([]);
  const [ratings, setRatings] = useState<Rating[]>([]);
  const [pastBooks, setPastBooks] = useState<PastBook[]>([]);
  const [meetingSheet, setMeetingSheet] = useState(false);
  const [addedNote, setAddedNote] = useState<string | null>(null);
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
      // Polls, the discussion and the rest are for members; an invitation shows the club and who's in it.
      const joined = me?.status === 'joined';
      const round = found?.book_round;
      const [pollRows, postRows, progressRows, ratingRows, pastRows] = joined
        ? await Promise.all([
            listPolls(id),
            round ? listPosts(id, round) : [],
            round ? listProgress(id, round) : [],
            listRatings(id),
            listPastBooks(id),
          ])
        : [[], [], [], [], []];
      setPolls(pollRows);
      setPosts(postRows);
      setProgressRows(progressRows);
      setRatings(ratingRows);
      setPastBooks(pastRows);
      // Puts a new club book on the member's library as Want to read, once, without holding up the page.
      if (found && me && joined) {
        addClubBookToLibrary(found, me)
          .then((added) => added && setAddedNote(found.book_title))
          .catch(() => {});
      }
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
      <View style={[ui.screen, page]}>
        <DetailHeader parent={CLUBS} />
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
  const percentOf = new Map(checkIns.map((p) => [p.user_id, p.percent]));
  const readingOver = isReadingOver(club);
  const myRating = ratings.find((r) => r.book_round === club.book_round && r.user_id === userId)?.rating ?? 0;

  const run = (fn: () => Promise<unknown>) =>
    fn()
      .then(load)
      .then(() => refreshClubAlerts(userId))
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
      if (confirm.kind === 'deletePost') await deletePost(confirm.post.id);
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
      case 'deletePost':
        return { title: 'Delete this post?', message: 'It’s removed from the discussion for everyone.', confirmLabel: 'Delete' };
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
            {book.work_key ? <Text style={styles.link}>Find an edition</Text> : null}
          </View>
        </Pressable>
      ) : (
        <Text style={ui.subtitle}>
          {isOwner ? 'Choose a book and how long everyone has to read it.' : 'The owner hasn’t chosen a book yet.'}
        </Text>
      )}
      {club.meeting_at || isOwner ? (
        <View style={styles.meeting}>
          <Ionicons name="calendar-outline" size={18} color={colors.primary} />
          <Text style={[ui.body, { flex: 1 }]}>
            {club.meeting_at
              ? `Meeting ${meetingLabel(club.meeting_at)}${club.meeting_place ? ` · ${club.meeting_place}` : ''}`
              : 'No meeting set'}
          </Text>
          {isOwner ? (
            <Pressable onPress={() => setMeetingSheet(true)} accessibilityRole="button" hitSlop={8}>
              <Text style={styles.link}>{club.meeting_at ? 'Edit' : 'Set meeting'}</Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}
      {book && joined ? (
        <CheckIn
          percent={percentOf.get(userId) ?? null}
          onSave={async (percent) => {
            await setProgress(club.id, percent);
            setProgressRows(await listProgress(club.id, club.book_round!));
          }}
        />
      ) : null}
      {book && joined && readingOver ? (
        <View style={styles.rate}>
          <Text style={styles.rateLabel}>{myRating ? 'Your rating' : 'Reading’s over. How was it?'}</Text>
          <StarRating
            value={myRating}
            onRate={(n) =>
              rateClubBook(club.id, n)
                .then(async () => setRatings(await listRatings(club.id)))
                .catch((e) => setError(message(e)))
            }
          />
          <AverageRating rating={averageRating(ratings, club.book_round)} />
        </View>
      ) : null}
      {addedNote ? <Text style={styles.note}>Added {addedNote} to your library as Want to read.</Text> : null}
      {isOwner ? (
        <Button
          title={book ? 'Change book' : 'Choose a book'}
          variant={book ? 'secondary' : 'primary'}
          onPress={() => setBookSheet({ book: null })}
        />
      ) : null}
    </View>
  );

  const discussionSection =
    joined && book && club.book_round ? (
      <View style={styles.section}>
        <View style={styles.sectionHeader}>
          <Text style={styles.sectionTitle}>Discussion</Text>
        </View>
        <Discussion
          posts={posts}
          userId={userId}
          isOwner={isOwner}
          previewCount={wide ? undefined : 3}
          onPost={async (body) => {
            await addPost(club.id, club.book_round!, body);
            setPosts(await listPosts(club.id, club.book_round!));
          }}
          onDelete={(post) => setConfirm({ kind: 'deletePost', post })}
        />
      </View>
    ) : null;

  const pastSection =
    joined && pastBooks.length ? (
      <View style={styles.section}>
        <View style={styles.sectionHeader}>
          <Text style={styles.sectionTitle}>Books we’ve read</Text>
        </View>
        {pastBooks.map((past) => (
          <View key={past.book_round} style={styles.past}>
            <Cover url={past.book_cover_url} title={past.book_title} />
            <View style={styles.pastText}>
              <Text style={styles.pastTitle} numberOfLines={2}>
                {past.book_title}
              </Text>
              {past.book_authors.length ? (
                <Text style={styles.pastMeta} numberOfLines={1}>
                  {past.book_authors.join(', ')}
                </Text>
              ) : null}
              {past.reading_ends ? (
                <Text style={styles.pastMeta}>Finished {shortDate(parseIsoDate(past.reading_ends) ?? new Date())}</Text>
              ) : null}
              <AverageRating rating={averageRating(ratings, past.book_round)} />
            </View>
          </View>
        ))}
      </View>
    ) : null;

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
            refreshClubAlerts(userId);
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
          {book && m.status === 'joined' && percentOf.has(m.user_id) ? <MemberProgress percent={percentOf.get(m.user_id)!} /> : null}
          {m.user_id === club.owner_id ? <Text style={styles.tag}>Owner</Text> : null}
          {m.status === 'invited' ? <Text style={[styles.tag, styles.tagMuted]}>Invited</Text> : null}
          {isOwner && m.user_id !== userId ? (
            <Pressable
              onPress={() => setConfirm({ kind: 'remove', member: m })}
              accessibilityRole="button"
              accessibilityLabel={`Remove ${profileName(m.profile)}`}
              style={styles.removeMember}
            >
              <Ionicons name="close-circle-outline" size={20} color={colors.muted} />
            </Pressable>
          ) : null}
        </View>
      ))}
      {joined && me ? (
        <View style={styles.setting}>
          <Text style={[ui.subtitle, { flex: 1 }]}>Add club books to my library as Want to read</Text>
          <Switch
            value={me.auto_add}
            onValueChange={(on) => run(() => setAutoAdd(club.id, userId, on))}
            trackColor={{ true: colors.primary, false: colors.border }}
            // Android otherwise tints the knob with its own teal accent.
            thumbColor={colors.surface}
            accessibilityLabel="Add club books to my library as Want to read"
          />
        </View>
      ) : null}
    </View>
  );

  return (
    <>
      <Stack.Screen options={{ title: club.name }} />
      {/* Scrolls the discussion box above the keyboard while you write. */}
      <KeyboardScroll style={ui.screen} contentContainerStyle={wide ? [page, styles.wideContent] : ui.content}>
        <DetailHeader title={club.name} parent={CLUBS} />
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
                    .then(() => refreshClubAlerts(userId))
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
              {discussionSection}
            </View>
            <View style={styles.aside}>
              {memberSection}
              {pastSection}
            </View>
          </View>
        ) : (
          <>
            {/* Polls come first: one closing soon matters more than scrolling through the talk. */}
            {bookCard}
            {pollSection}
            {discussionSection}
            {memberSection}
            {pastSection}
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
      </KeyboardScroll>

      <ClubBookSheet
        visible={bookSheet !== null}
        initialBook={bookSheet?.book}
        onClose={() => setBookSheet(null)}
        onSave={async (picked, starts, ends) => {
          await setClubBook(club.id, picked, starts, ends);
          await load();
        }}
      />
      <MeetingSheet
        visible={meetingSheet}
        meetingAt={club.meeting_at}
        place={club.meeting_place}
        onClose={() => setMeetingSheet(false)}
        onSave={async (when, place) => {
          await setMeeting(club.id, when, place);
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

/** A member's latest check-in, as a short bar. */
function MemberProgress({ percent }: { percent: number }) {
  return (
    <View style={styles.memberProgress} accessibilityLabel={`${percent}% read`}>
      <View style={styles.memberTrack}>
        <View style={[styles.fill, { width: `${percent}%` }]} />
      </View>
      <Text style={styles.memberPercent}>{percent === 100 ? 'Done' : `${percent}%`}</Text>
    </View>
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
  wideContent: { paddingBottom: 48, gap: 16 },
  // A 44-point target that doesn't push the row apart.
  removeMember: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center', margin: -12 },
  error: { color: colors.danger },
  row: { flexDirection: 'row', gap: 8 },
  inviteBanner: { gap: 10, borderColor: colors.brass, backgroundColor: colors.tint },
  columns: { flexDirection: 'row', alignItems: 'flex-start', gap: 32 },
  main: { flex: 3, gap: 16 },
  aside: { flex: 2, gap: 16 },
  bookCard: { gap: 12, padding: 16 },
  cardLabel: { fontSize: typeScale.fine, fontWeight: '600', color: colors.muted },
  book: { flexDirection: 'row', gap: 16 },
  bookText: { flex: 1, gap: 4 },
  bookTitle: { ...fonts.title, fontSize: typeScale.section, color: colors.text },
  dates: { fontSize: typeScale.body, color: colors.text, marginTop: 4 },
  progressWrap: { gap: 4, marginTop: 4 },
  track: { height: 6, borderRadius: 3, backgroundColor: colors.tint, overflow: 'hidden' },
  fill: { height: 6, borderRadius: 3, backgroundColor: colors.primary },
  progressLabel: { fontSize: typeScale.fine, fontWeight: '600', color: colors.primary },
  link: { color: colors.primary, fontWeight: '600', fontSize: typeScale.body },
  section: { gap: 10 },
  sectionHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 8 },
  sectionTitle: { fontSize: typeScale.item, fontWeight: '700', color: colors.text },
  headerAction: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingVertical: 4 },
  invites: { gap: 10 },
  person: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 40 },
  tag: {
    fontSize: typeScale.fine,
    fontWeight: '700',
    color: colors.primary,
    backgroundColor: colors.tint,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: radius.small,
    overflow: 'hidden',
  },
  tagMuted: { color: colors.muted, backgroundColor: colors.border },
  danger: { marginTop: 24, alignSelf: 'flex-start' },
  meeting: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 4 },
  rate: { gap: 6 },
  rateLabel: { fontSize: typeScale.body, fontWeight: '700', color: colors.text },
  note: { fontSize: typeScale.fine, color: colors.success, fontWeight: '600' },
  memberProgress: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  memberTrack: { width: 60, height: 6, borderRadius: 3, backgroundColor: colors.tint, overflow: 'hidden' },
  memberPercent: { fontSize: typeScale.fine, fontWeight: '600', color: colors.muted, minWidth: 32 },
  setting: { flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 8 },
  past: { flexDirection: 'row', gap: 12, alignItems: 'flex-start' },
  pastText: { flex: 1, gap: 2 },
  pastTitle: { fontSize: typeScale.body, fontWeight: '600', color: colors.text },
  pastMeta: { fontSize: typeScale.fine, color: colors.muted },
});
