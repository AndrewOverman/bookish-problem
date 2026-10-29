import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { useAuth } from '../../lib/auth';
import { isoDate, parseIsoDate } from '../../lib/clubs';
import {
  addBookToShelf,
  getMyCopyOfBook,
  getMyTags,
  removeUserBook,
  setReadingStatus,
  updateUserBook,
} from '../../lib/collection';
import { friendlyError } from '../../lib/errors';
import { getFriendCopies, type FriendCopy } from '../../lib/friendCopies';
import { FREE_LIMITS, usePlan } from '../../lib/plus';
import { useSpineTheme } from '../../lib/spineTheme';
import {
  isFinished,
  pickStatus,
  ratingLabel,
  statusKey,
  statusLabel,
  statusOptions,
  useCustomStatuses,
  type StatusOption,
} from '../../lib/statuses';
import { MAX_TAGS } from '../../lib/tags';
import type { Book, ReadingStatus, Shelf, UserBook } from '../../lib/types';
import { Button } from '../Button';
import { BuyButton } from '../BuyButton';
import { DateChoice, type DatePreset } from '../club/DateChoice';
import { ConfirmDialog } from '../ConfirmDialog';
import { colors, fonts, radius, typeScale, ui } from '../theme';
import { CoverFace } from './BookFaces';
import { BookSpread } from './BookSpread';
import { SeriesLink } from './SeriesLink';
import { bookLook } from './bookLook';
import { DetailTabs, type DetailTab } from './DetailTabs';
import { FriendsWithBook } from './FriendsWithBook';
import { LoanHistory } from './LoanHistory';
import { LoanSection } from './LoanSection';
import { TagEditor } from './TagEditor';

const FINISH_PRESETS: DatePreset[] = [
  { label: 'Today', days: 0 },
  { label: 'Yesterday', days: -1 },
  { label: 'A week ago', days: -7 },
];
const EARLIEST = new Date(1900, 0, 1);

/**
 * The finish date, editable so books read before they were added land in the right year on the
 * Statistics screen: quick picks for recent days, or any past date typed in. Saves as soon as it's valid.
 */
function FinishedDate({ value, onSave }: { value: string | null; onSave: (date: string) => void }) {
  const today = new Date();
  const [chosen, setChosen] = useState<Date | null>(value ? parseIsoDate(value) : null);
  return (
    <View style={styles.finished}>
      <DateChoice
        label="Finished on"
        labelStyle={styles.label}
        presets={FINISH_PRESETS}
        from={today}
        value={chosen}
        min={EARLIEST}
        max={today}
        onChange={(date) => {
          setChosen(date);
          if (date && isoDate(date) !== value) onSave(isoDate(date));
        }}
      />
    </View>
  );
}

/** The fields a status change sets, so the chips can move before the save finishes. */
function statusChanges(item: UserBook, option: StatusOption): Partial<UserBook> {
  if (option.custom) return { custom_status_id: option.key, custom_status: { id: option.key, label: option.label } };
  return readingChanges(item, option.key as ReadingStatus);
}

/** The same fields setReadingStatus saves. */
function readingChanges(item: UserBook, status: ReadingStatus): Partial<UserBook> {
  const today = isoDate(new Date());
  return {
    reading_status: status,
    custom_status_id: null,
    custom_status: null,
    started_at: status === 'reading' && !item.started_at ? today : item.started_at,
    finished_at: status === 'read' && !item.finished_at ? today : item.finished_at,
  };
}

/**
 * For a friend's copy: add the same edition to your own wishlist or library, or see that it's
 * already there.
 */
function FriendCopyActions({ book }: { book: Book }) {
  const userId = useAuth().session?.user.id;
  // Undefined while checking; null when you don't have it.
  const [mine, setMine] = useState<Shelf | null | undefined>(undefined);
  const [busy, setBusy] = useState<Shelf | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!userId) return;
    let live = true;
    getMyCopyOfBook(userId, book.id)
      .then((copy) => live && setMine(copy?.shelf ?? null))
      .catch(() => live && setMine(null));
    return () => {
      live = false;
    };
  }, [userId, book.id]);

  if (!userId || mine === undefined) return null;
  if (mine) {
    return (
      <View style={styles.mine}>
        <Ionicons name={mine === 'library' ? 'checkmark-circle' : 'heart'} size={18} color={colors.primary} />
        <Text style={styles.mineText}>{mine === 'library' ? 'In your library' : 'On your wishlist'}</Text>
      </View>
    );
  }

  const add = async (shelf: Shelf) => {
    setBusy(shelf);
    setError(null);
    try {
      await addBookToShelf(userId, book.id, shelf);
      setMine(shelf);
    } catch (e) {
      setError(friendlyError(e));
    } finally {
      setBusy(null);
    }
  };

  return (
    <View style={styles.section}>
      <Text style={styles.label}>Your copy</Text>
      <View style={styles.friendButtons}>
        <Button title="Add to my wishlist" onPress={() => add('wishlist')} loading={busy === 'wishlist'} disabled={busy !== null} />
        <Button title="I have this too" variant="secondary" onPress={() => add('library')} loading={busy === 'library'} disabled={busy !== null} />
      </View>
      {error ? <Text style={{ color: colors.danger }}>{error}</Text> : null}
    </View>
  );
}

type TabKey = 'copy' | 'loans' | 'friends' | 'edition';

type Props = {
  item: UserBook;
  /** The collector's name, shown when this is a friend's copy. */
  ownerName: string | null;
  editable: boolean;
  onChanged: () => Promise<void>;
  /**
   * 'page' stacks everything in one column (phones). 'spread' lays it out as an open book:
   * the title page on the left, the collector's own notes on the right (wide screens).
   */
  layout?: 'page' | 'spread';
  /** Closes the book after "Remove from library"; goes back by default. */
  onRemoved?: () => void;
  /** Phones: room for the status bar and close button above the cover, inside the cloth band. */
  topInset?: number;
};

/** What one collector has recorded about their copy of a book. */
export function CopyDetails({ item: saved, ownerName, editable, onChanged, layout = 'page', onRemoved, topInset = 0 }: Props) {
  // Changes show at once and are saved in the background; a failed save puts them back.
  const [pending, setPending] = useState<Partial<UserBook>>({});
  const inFlight = useRef(0);
  const item: UserBook = { ...saved, ...pending };
  const spineTheme = useSpineTheme().theme;
  const { session } = useAuth();
  const { unlocked } = usePlan(editable ? session?.user.id : undefined);
  const tagLimit = unlocked ? MAX_TAGS : FREE_LIMITS.tagsPerBook;
  const book = item.books;
  const { statuses: customStatuses } = useCustomStatuses(editable ? item.user_id : null);
  const [notes, setNotes] = useState(item.notes ?? '');
  // Notes save when the box loses focus, but closing the book on a phone can skip that (the keyboard
  // stays up while the close button is tapped), so anything unsaved is saved on the way out too.
  const unsaved = useRef({ id: item.id, typed: notes, saved: item.notes ?? '' });
  useEffect(() => {
    unsaved.current = { id: item.id, typed: notes, saved: item.notes ?? '' };
  }, [item.id, item.notes, notes]);
  useEffect(
    () => () => {
      const { id, typed, saved } = unsaved.current;
      if (editable && typed !== saved) updateUserBook(id, { notes: typed.trim() || null }).catch(() => {});
    },
    [editable],
  );
  const tags = item.tags ?? [];
  const [libraryTags, setLibraryTags] = useState<string[][]>([]);
  const userId = editable ? item.user_id : null;

  useEffect(() => {
    if (!userId) return;
    let live = true;
    // Suggestions are a nicety: without them the editor still works.
    getMyTags(userId)
      .then((lists) => live && setLibraryTags(lists))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [userId]);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<TabKey>('copy');

  // Friends' copies of this book, for the Friends tab and its count.
  const me = session?.user.id;
  const [friendCopies, setFriendCopies] = useState<FriendCopy[] | null>(null);
  const [friendsError, setFriendsError] = useState<string | null>(null);
  useEffect(() => {
    if (!me) return;
    let live = true;
    getFriendCopies(book, me, item.user_id)
      .then((copies) => live && setFriendCopies(copies))
      .catch((e) => live && setFriendsError(friendlyError(e)));
    return () => {
      live = false;
    };
    // The book row stays the same for a copy; its id is enough to refetch on.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [me, book.id, item.user_id]);
  const [confirmRemove, setConfirmRemove] = useState(false);
  const [removing, setRemoving] = useState(false);
  const [removeError, setRemoveError] = useState<string | null>(null);

  async function act(changes: Partial<UserBook>, fn: () => Promise<void>) {
    setError(null);
    setPending((p) => ({ ...p, ...changes }));
    inFlight.current += 1;
    try {
      await fn();
      await onChanged();
    } catch (e) {
      setError(`Couldn’t save. ${friendlyError(e)}`);
    } finally {
      inFlight.current -= 1;
      // Once every save is back, the reloaded copy has the real values (or the old ones, after a failure).
      if (inFlight.current === 0) setPending({});
    }
  }

  const saveNotes = () => {
    if (notes === (item.notes ?? '')) return;
    const next = notes.trim() || null;
    act({ notes: next }, () => updateUserBook(item.id, { notes: next }));
  };

  const remove = async () => {
    setRemoving(true);
    setRemoveError(null);
    try {
      await removeUserBook(item.id);
      setConfirmRemove(false);
      if (onRemoved) onRemoved();
      else router.back();
    } catch (e) {
      setRemoveError(friendlyError(e));
    } finally {
      setRemoving(false);
    }
  };

  const look = bookLook(book, spineTheme);
  const facts = [
    ['Edition', book.edition_name],
    ['Format', book.format],
    ['Publisher', book.publisher],
    ['Published', book.published_date],
    ['Pages', book.page_count?.toString()],
    ['ISBN-13', book.isbn13],
  ].filter(([, v]) => v);

  // The edition's imprint, like the copyright page: what's printed in the book, not what you've recorded.
  const colophon = facts.length > 0 && (
    <View style={styles.section} testID="edition-facts">
      <Text style={styles.label}>About this edition</Text>
      <View style={styles.factGrid}>
        {facts.map(([label, value]) => (
          <View key={label} style={styles.fact}>
            <Text style={styles.factLabel}>{label}</Text>
            <Text style={[ui.body, label === 'ISBN-13' && styles.figures]} selectable>
              {value}
            </Text>
          </View>
        ))}
      </View>
    </View>
  );

  // A friend's name loads after the book does, so their copy reads "A friend's" until then.
  const whose = editable ? 'Your' : ownerName ? `${ownerName}’s` : 'A friend’s';
  const tabs: DetailTab<TabKey>[] = [
    { key: 'copy', label: `${whose} ${item.shelf === 'wishlist' ? 'wishlist' : 'copy'}` },
    // Who has it is private to the owner; friends see "On loan" on the copy tab.
    ...(editable && item.shelf === 'library' ? [{ key: 'loans' as const, label: 'Loans' }] : []),
    { key: 'friends', label: friendCopies?.length ? `Friends (${friendCopies.length})` : 'Friends' },
    // The open book shows the edition on its left-hand page instead.
    ...(layout === 'page' ? [{ key: 'edition' as const, label: 'Edition' }] : []),
  ];
  const active = tabs.some((t) => t.key === tab) ? tab : 'copy';

  // The book itself: cover, title, author and series, centred like a title page.
  const titlePage = (coverWidth: number) => (
    <View style={styles.titlePage}>
      <CoverFace
        book={book}
        width={coverWidth}
        height={coverWidth * 1.5}
        finished={isFinished(item)}
        onLoan={item.on_loan}
        style={styles.bigCover}
      />
      <Text style={styles.bookTitle} accessibilityRole="header">
        {book.title}
      </Text>
      {book.subtitle ? <Text style={[ui.subtitle, styles.centered]}>{book.subtitle}</Text> : null}
      <Text style={[styles.byline, styles.centered]}>{book.authors.join(', ')}</Text>
      <SeriesLink book={book} centered />
    </View>
  );

  const yourCopy = (
    <>
      {error ? <Text style={{ color: colors.danger }}>{error}</Text> : null}
      {/* Wishlist books are the ones people are about to buy, for themselves or as a gift. */}
      {item.shelf === 'wishlist' ? <BuyButton edition={book} /> : null}
      {item.shelf === 'library' && (
        <View style={styles.section}>
          <Text style={styles.label}>Reading status</Text>
          {editable && item.reading_status === 'reading' && !isFinished(item) ? (
            // One obvious tap to finish the book you're reading; it also saves today as the finish date.
            <Pressable
              accessibilityRole="button"
              onPress={() => act(readingChanges(item, 'read'), () => setReadingStatus(item, 'read'))}
              style={({ pressed }) => [styles.finishButton, pressed && { opacity: 0.6 }]}
            >
              <Ionicons name="checkmark-circle" size={20} color={colors.primaryText} />
              <Text style={styles.finishText}>Mark as finished</Text>
            </Pressable>
          ) : null}
          {editable ? (
            <View style={styles.chips} accessibilityRole="radiogroup" accessibilityLabel="Reading status">
              {statusOptions(customStatuses).map((s) => (
                <Pressable
                  key={s.key}
                  onPress={() => act(statusChanges(item, s), () => pickStatus(item, s))}
                  accessibilityRole="radio"
                  accessibilityState={{ checked: statusKey(item) === s.key }}
                  style={[styles.chip, statusKey(item) === s.key && styles.chipActive]}
                >
                  <Text style={[ui.body, statusKey(item) === s.key && styles.chipTextActive]}>{s.label}</Text>
                </Pressable>
              ))}
            </View>
          ) : (
            <Text style={ui.body}>{statusLabel(item)}</Text>
          )}
        </View>
      )}

      {/* When you read it belongs with how far you've got. */}
      {(item.started_at || item.finished_at || (editable && item.reading_status === 'read')) && (
        <View style={styles.dates}>
          {item.started_at ? (
            <Text style={ui.body}>
              <Text style={styles.muted}>Started </Text>
              {item.started_at}
            </Text>
          ) : null}
          {editable && item.reading_status === 'read' ? (
            <FinishedDate
              value={item.finished_at}
              onSave={(finished_at) => act({ finished_at }, () => updateUserBook(item.id, { finished_at }))}
            />
          ) : item.finished_at ? (
            <Text style={ui.body}>
              <Text style={styles.muted}>Finished </Text>
              {item.finished_at}
            </Text>
          ) : null}
        </View>
      )}

      <View style={styles.section}>
        <Text style={styles.label}>Rating</Text>
        {editable ? (
          <View style={styles.stars} accessibilityRole="radiogroup" accessibilityLabel={ratingLabel(item.rating)}>
            {[1, 2, 3, 4, 5].map((n) => (
              <Pressable
                key={n}
                accessibilityRole="radio"
                accessibilityLabel={`${n} star${n > 1 ? 's' : ''}`}
                accessibilityState={{ checked: item.rating === n }}
                accessibilityHint={item.rating === n ? 'Tap again to clear the rating' : undefined}
                // Tapping the current rating again clears it.
                onPress={() => {
                  const rating = item.rating === n ? null : n;
                  act({ rating }, () => updateUserBook(item.id, { rating }));
                }}
                style={styles.star}
              >
                <Ionicons
                  name={item.rating && n <= item.rating ? 'star' : 'star-outline'}
                  size={28}
                  color={colors.primary}
                />
              </Pressable>
            ))}
          </View>
        ) : (
          <View style={styles.readOnlyStars} accessible accessibilityLabel={ratingLabel(item.rating)}>
            {[1, 2, 3, 4, 5].map((n) => (
              <Ionicons key={n} name={item.rating && n <= item.rating ? 'star' : 'star-outline'} size={24} color={colors.primary} />
            ))}
          </View>
        )}
      </View>

      <TagEditor
        tags={tags}
        editable={editable}
        libraryTags={libraryTags}
        maxTags={tagLimit}
        onSave={async (next) => {
          await updateUserBook(item.id, { tags: next });
          await onChanged();
        }}
      />

      {/* Your own loans have their own tab. */}
      {editable ? null : <LoanSection item={item} editable={false} onChanged={onChanged} />}

      <View style={styles.section}>
        <Text style={styles.label}>Notes</Text>
        {editable ? (
          <TextInput
            style={[ui.input, styles.notes]}
            multiline
            value={notes}
            onChangeText={setNotes}
            onBlur={saveNotes}
            placeholder="Where you got it, who signed it, what you thought…"
            placeholderTextColor={colors.muted}
          />
        ) : (
          <Text style={ui.body}>{item.notes || 'No notes yet.'}</Text>
        )}
      </View>
    </>
  );

  const editionLink =
    editable && book.isbn13 ? (
        <Pressable
          onPress={() => router.push({ pathname: '/book/[isbn]', params: { isbn: book.isbn13! } })}
          accessibilityRole="link"
          style={styles.linkPress}
        >
          <Text style={styles.link}>See this edition</Text>
        </Pressable>
      ) : null;

  const footer = (
    <>
      {editable ? null : <FriendCopyActions book={book} />}

      {editable ? (
        <View style={styles.removeRow}>
          <Button
            title={item.shelf === 'library' ? 'Remove from library' : 'Remove from wishlist'}
            variant="danger"
            onPress={() => setConfirmRemove(true)}
          />
          <ConfirmDialog
            visible={confirmRemove}
            title="Remove this book?"
            message={`“${book.title}” will leave your ${item.shelf === 'library' ? 'library' : 'wishlist'}, along with your rating, tags, notes, dates and any loan.`}
            confirmLabel="Remove"
            onConfirm={remove}
            onCancel={() => {
              setConfirmRemove(false);
              setRemoveError(null);
            }}
            busy={removing}
            error={removeError}
          />
        </View>
      ) : null}
    </>
  );

  const tabBody =
    active === 'loans' ? (
      <>
        <LoanSection item={item} editable={editable} onChanged={onChanged} />
        <LoanHistory item={item} />
      </>
    ) : active === 'friends' ? (
      <FriendsWithBook book={book} copies={friendCopies} error={friendsError} />
    ) : active === 'edition' ? (
      <>
        {colophon || <Text style={styles.muted}>Open Library has no more details about this edition.</Text>}
        {editionLink}
      </>
    ) : (
      <>
        {yourCopy}
        {footer}
      </>
    );
  const tabBar = <DetailTabs tabs={tabs} active={active} onChange={setTab} />;

  if (layout === 'spread') {
    return (
      <BookSpread
        cloth={look.cloth}
        left={
          <>
            {titlePage(180)}
            {/* The imprint sits at the foot of the title page. */}
            <View style={styles.push} />
            {colophon}
            {editionLink}
          </>
        }
        right={
          <>
            {tabBar}
            {tabBody}
          </>
        }
      />
    );
  }

  // Phones keep the header short so each tab fits on screen: the cover sits beside the title,
  // its top half on the book's own cloth, like the boards of the open book on wide screens.
  const coverWidth = 88;
  const onCloth = coverWidth * 1.5 * 0.45;
  return (
    <View>
      <View testID="cloth-band" style={[styles.band, { backgroundColor: look.cloth, height: topInset + 64 + onCloth }]}>
        {/* A shade darker than the cover, so a cloth cover still stands out against its own colour. */}
        <View style={[StyleSheet.absoluteFill, styles.shade]} />
      </View>
      <View style={[styles.column, { paddingTop: topInset + 64 }]}>
        <View style={styles.phoneHeader}>
          <CoverFace
            book={book}
            width={coverWidth}
            height={coverWidth * 1.5}
            finished={isFinished(item)}
            onLoan={item.on_loan}
            style={styles.bigCover}
          />
          <View style={[styles.phoneTitle, { paddingTop: onCloth + 10 }]}>
            <Text style={styles.phoneBookTitle} accessibilityRole="header">
              {book.title}
            </Text>
            {book.subtitle ? <Text style={ui.subtitle}>{book.subtitle}</Text> : null}
            <Text style={styles.byline}>{book.authors.join(', ')}</Text>
            <SeriesLink book={book} />
          </View>
        </View>
        {tabBar}
        {tabBody}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  band: { position: 'absolute', top: 0, left: 0, right: 0 },
  shade: { backgroundColor: 'rgba(0, 0, 0, 0.22)' },
  column: { width: '100%', maxWidth: 640, alignSelf: 'center', paddingHorizontal: 16, gap: 24 },
  push: { flexGrow: 1 },
  factGrid: { flexDirection: 'row', flexWrap: 'wrap', rowGap: 12 },
  fact: { width: '50%', paddingRight: 12, gap: 2 },
  factLabel: { fontSize: typeScale.fine, color: colors.muted },
  figures: { fontVariant: ['tabular-nums'] },
  section: { gap: 8 },
  label: { fontSize: typeScale.body, fontWeight: '600', color: colors.text },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.round,
    paddingHorizontal: 14,
    minHeight: 44,
    justifyContent: 'center',
    backgroundColor: colors.surface,
  },
  chipActive: { backgroundColor: colors.primary, borderColor: colors.primary },
  chipTextActive: { color: colors.primaryText, fontWeight: '600' },
  finishButton: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 8,
    borderRadius: radius.small,
    paddingVertical: 10,
    paddingHorizontal: 16,
    backgroundColor: colors.primary,
  },
  finishText: { color: colors.primaryText, fontWeight: '700', fontSize: typeScale.body },
  // Each star's padding makes a 44-point target; it also spaces them out.
  stars: { flexDirection: 'row', marginLeft: -8 },
  star: { padding: 8 },
  readOnlyStars: { flexDirection: 'row', gap: 4 },
  dates: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 20 },
  finished: { flexBasis: '100%' },
  mine: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  mineText: { color: colors.primary, fontWeight: '600', fontSize: typeScale.body },
  friendButtons: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  linkPress: { alignSelf: 'flex-start', minHeight: 44, justifyContent: 'center' },
  removeRow: { alignSelf: 'flex-start', marginTop: 8 },
  muted: { color: colors.muted },
  notes: { minHeight: 96, textAlignVertical: 'top' },
  link: { color: colors.primary, fontWeight: '600', fontSize: typeScale.body },
  titlePage: { alignItems: 'center', gap: 6 },
  phoneHeader: { flexDirection: 'row', gap: 16 },
  phoneTitle: { flex: 1, gap: 4 },
  phoneBookTitle: { ...fonts.title, fontSize: typeScale.section, lineHeight: 28, color: colors.text },
  bigCover: { marginBottom: 14, shadowColor: '#000', shadowOpacity: 0.3, shadowRadius: 12, shadowOffset: { width: 0, height: 6 }, elevation: 8 },
  bookTitle: { ...fonts.title, fontSize: typeScale.page, lineHeight: 34, color: colors.text, textAlign: 'center' },
  byline: { ...fonts.bookItalic, fontSize: typeScale.item, color: colors.text },
  centered: { textAlign: 'center' },
});
