import Ionicons from '@expo/vector-icons/Ionicons';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Image, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { Button } from '../../components/Button';
import { BuyButton } from '../../components/BuyButton';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { pageStyle, useIsWide } from '../../components/layout';
import { colors, serif, ui } from '../../components/theme';
import { useAuth } from '../../lib/auth';
import { lookupIsbn, normalizeIsbn } from '../../lib/bookApi';
import { addToShelf, getCatalogBook, getUserBookByIsbn, removeUserBook, updateUserBook } from '../../lib/collection';
import { parseEditionParam } from '../../lib/edition';
import { pickStatus, statusKey, statusOptions, useCustomStatuses } from '../../lib/statuses';
import { isSupabaseConfigured } from '../../lib/supabase';
import type { Edition, Shelf, UserBook } from '../../lib/types';
import { shownError } from '../../lib/errorLog';

export default function BookScreen() {
  const { isbn, edition: editionParam, from } = useLocalSearchParams<{ isbn: string; edition?: string; from?: string }>();
  const { session } = useAuth();
  const userId = session?.user.id;
  const wide = useIsWide();

  const [linkedEdition] = useState(() => parseEditionParam(editionParam));
  const [edition, setEdition] = useState<Edition | null>(linkedEdition);
  const [loading, setLoading] = useState(!linkedEdition);
  const [owned, setOwned] = useState<UserBook | null>(null);
  const { statuses: customStatuses } = useCustomStatuses(userId);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmRemove, setConfirmRemove] = useState(false);

  useEffect(() => {
    if (linkedEdition) return;
    let live = true;
    (async () => {
      let found: Edition | null = null;
      let failed = false;
      // A book someone has added before (including by hand) is already in the shared catalogue.
      const isbn13 = normalizeIsbn(isbn);
      if (userId && isbn13) found = await getCatalogBook(isbn13).catch(() => null);
      if (!found) {
        try {
          found = await lookupIsbn(isbn);
        } catch {
          failed = true;
        }
      }
      // Open Library may not know this ISBN (or be unreachable) even though the book is already on
      // the user's shelf. Their copy has everything this page needs, including the Remove button.
      if (!found && userId) {
        const copy = await getUserBookByIsbn(userId, isbn).catch(() => null);
        if (copy) found = copy.books;
      }
      if (!live) return;
      setEdition(found);
      if (!found && failed) setError("Couldn't look up this ISBN.");
      setLoading(false);
    })();
    return () => {
      live = false;
    };
  }, [isbn, linkedEdition, userId]);

  const isbn13 = edition?.isbn13;
  const refreshOwned = useCallback(
    () => (userId && isbn13 ? getUserBookByIsbn(userId, isbn13).then(setOwned) : Promise.resolve()),
    [userId, isbn13],
  );

  useEffect(() => {
    refreshOwned();
  }, [refreshOwned]);

  async function act(fn: () => Promise<void>) {
    setBusy(true);
    setError(null);
    try {
      await fn();
      await refreshOwned();
    } catch (e) {
      setError(shownError(e));
    } finally {
      setBusy(false);
    }
  }

  if (loading) return <ActivityIndicator style={{ marginTop: 32 }} color={colors.primary} />;
  if (!edition) return <NotFound isbn={isbn} failed={error} signedIn={!!userId} fromScan={from === 'scan'} wide={wide} />;

  const shelve = (shelf: Shelf) => act(() => addToShelf(userId!, edition, shelf));

  const facts = [
    ['Publisher', edition.publisher],
    ['Published', edition.published_date],
    ['Format', edition.format],
    ['Pages', edition.page_count?.toString()],
    ['ISBN-13', edition.isbn13],
    ['ISBN-10', edition.isbn10],
  ].filter(([, v]) => v);

  const cover = edition.cover_url ? (
    <Image source={{ uri: edition.cover_url }} style={[styles.cover, wide && styles.wideCover]} />
  ) : wide ? (
    <View style={[styles.cover, styles.wideCover, styles.placeholder]}>
      <Text style={styles.placeholderText}>{edition.title.slice(0, 1)}</Text>
    </View>
  ) : null;

  const heading = (
    <View style={{ flex: wide ? undefined : 1, gap: wide ? 6 : 4 }}>
      <Text style={[ui.title, wide && styles.wideTitle]}>{edition.title}</Text>
      {edition.subtitle ? <Text style={[ui.subtitle, wide && styles.wideSubtitle]}>{edition.subtitle}</Text> : null}
      <Text style={[ui.body, wide && styles.wideAuthors]}>{edition.authors.join(', ')}</Text>
      {edition.edition_name ? <Text style={[styles.edition, wide && styles.wideEdition]}>{edition.edition_name}</Text> : null}
    </View>
  );

  const details = (
    <View style={[ui.card, styles.facts]}>
      {facts.map(([label, value]) => (
        <View key={label} style={styles.fact}>
          <Text style={styles.factLabel}>{label}</Text>
          <Text style={[ui.body, { flex: 1 }]} selectable>
            {value}
          </Text>
        </View>
      ))}
    </View>
  );

  // Full-width stacked buttons on phones; buttons sized to their labels, side by side, on wide screens.
  const buttonRowStyle = wide ? styles.buttonRow : styles.buttonColumn;

  const actions = (
    <View style={styles.actions}>
      {error && <Text style={{ color: colors.danger }}>{error}</Text>}

      {!isSupabaseConfigured ? null : !userId ? (
        <>
          <Text style={ui.subtitle}>Sign in to add this book to your library or wishlist.</Text>
          <View style={buttonRowStyle}>
            <Button title="Sign in" variant="secondary" onPress={() => router.push('/sign-in')} />
          </View>
        </>
      ) : !owned ? (
        <View style={buttonRowStyle}>
          <Button title="Add to library" onPress={() => shelve('library')} loading={busy} />
          <Button title="Add to wishlist" variant="secondary" onPress={() => shelve('wishlist')} disabled={busy} />
        </View>
      ) : owned.shelf === 'wishlist' ? (
        <>
          <Text style={ui.subtitle}>On your wishlist</Text>
          <View style={buttonRowStyle}>
            <Button title="I got it: move to library" onPress={() => act(() => updateUserBook(owned.id, { shelf: 'library' }))} loading={busy} />
            <Button title="Remove from wishlist" variant="danger" onPress={() => act(() => removeUserBook(owned.id))} disabled={busy} />
          </View>
        </>
      ) : (
        <>
          <Text style={ui.subtitle}>In your library · reading status</Text>
          <View style={styles.statuses}>
            {statusOptions(customStatuses).map((s) => (
              <Pressable
                key={s.key}
                disabled={busy}
                onPress={() => act(() => pickStatus(owned, s))}
                style={[styles.status, statusKey(owned) === s.key && styles.statusActive]}
              >
                <Text style={[ui.body, statusKey(owned) === s.key && { color: colors.primaryText, fontWeight: '600' }]}>
                  {s.label}
                </Text>
              </Pressable>
            ))}
          </View>
          <View style={buttonRowStyle}>
            <Button title="Remove from library" variant="danger" onPress={() => setConfirmRemove(true)} disabled={busy} />
          </View>
          <ConfirmDialog
            visible={confirmRemove}
            title="Remove this book?"
            message={`“${edition.title}” will leave your library, along with your rating, tags, notes, dates and any loan.`}
            confirmLabel="Remove"
            busy={busy}
            onCancel={() => setConfirmRemove(false)}
            onConfirm={() => act(() => removeUserBook(owned.id)).then(() => setConfirmRemove(false))}
          />
        </>
      )}
      {!owned || owned.shelf === 'wishlist' ? <BuyButton edition={edition} /> : null}
    </View>
  );

  if (wide) {
    // Wide screens: cover on the left, everything else in a reading column beside it.
    return (
      <ScrollView style={ui.screen} contentContainerStyle={[pageStyle('regular', true), styles.wideContent]}>
        <View style={styles.wideLayout}>
          {cover}
          <View style={styles.wideMain}>
            {heading}
            {actions}
            {details}
          </View>
        </View>
      </ScrollView>
    );
  }

  return (
    <ScrollView style={ui.screen} contentContainerStyle={ui.content}>
      <View style={styles.header}>
        {cover}
        {heading}
      </View>
      {details}
      {actions}
    </ScrollView>
  );
}

/** When no catalogue knows the ISBN: add it by hand, search by title instead, or scan another. */
function NotFound({
  isbn,
  failed,
  signedIn,
  fromScan,
  wide,
}: {
  isbn: string;
  failed: string | null;
  signedIn: boolean;
  fromScan: boolean;
  wide: boolean;
}) {
  const shownIsbn = normalizeIsbn(isbn) ?? isbn;
  return (
    <ScrollView style={ui.screen} contentContainerStyle={[ui.content, pageStyle('narrow', wide), styles.notFound]}>
      {/* Opened from a link there's nowhere to go back to, so offer the library instead. */}
      {!router.canGoBack() ? (
        <Stack.Screen
          options={{
            headerLeft: () => (
              <Pressable onPress={() => router.replace('/')} accessibilityRole="button" accessibilityLabel="Back" hitSlop={12}>
                <Ionicons name="chevron-back" size={26} color={colors.primary} />
              </Pressable>
            ),
          }}
        />
      ) : null}
      <View style={styles.notFoundIcon}>
        <Ionicons name={failed ? 'cloud-offline-outline' : 'help-circle-outline'} size={32} color={colors.primary} />
      </View>
      <Text style={[ui.title, { textAlign: 'center' }]}>{failed ? 'Couldn’t look this book up' : 'We couldn’t find this book'}</Text>
      <Text style={[ui.subtitle, { textAlign: 'center' }]}>
        {failed
          ? `${failed} You can still add it yourself.`
          : `Open Library doesn’t know ISBN ${shownIsbn} yet. You can add it yourself in a few seconds.`}
      </Text>
      <View style={styles.buttonColumn}>
        {signedIn ? (
          <Button title="Add it yourself" onPress={() => router.push({ pathname: '/add-book', params: { isbn: shownIsbn } })} />
        ) : (
          <Button title="Sign in to add it yourself" onPress={() => router.push('/sign-in')} />
        )}
        <Button title="Search by title" variant="secondary" onPress={() => router.navigate('/search')} />
        {fromScan ? <Button title="Scan another" variant="secondary" onPress={() => router.back()} /> : null}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  notFound: { alignItems: 'stretch', gap: 12, paddingTop: 32 },
  notFoundIcon: {
    alignSelf: 'center',
    width: 64,
    height: 64,
    borderRadius: 32,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.tint,
  },
  header: { flexDirection: 'row', gap: 16 },
  cover: { width: 110, height: 165, borderRadius: 6, backgroundColor: colors.border },
  placeholder: { alignItems: 'center', justifyContent: 'center' },
  placeholderText: { fontSize: 64, fontWeight: '700', color: colors.muted },
  edition: { color: colors.primary, fontWeight: '600' },
  facts: { gap: 6 },
  fact: { flexDirection: 'row', gap: 12 },
  factLabel: { width: 84, fontSize: 15, color: colors.muted },
  actions: { gap: 12 },
  buttonColumn: { gap: 12 },
  buttonRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  statuses: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  status: { borderWidth: 1, borderColor: colors.border, borderRadius: 16, paddingHorizontal: 12, paddingVertical: 8, backgroundColor: colors.surface },
  statusActive: { backgroundColor: colors.primary, borderColor: colors.primary },
  wideContent: { paddingTop: 40, paddingBottom: 64 },
  wideLayout: { flexDirection: 'row', alignItems: 'flex-start', gap: 48 },
  wideMain: { flex: 1, gap: 28 },
  wideCover: {
    width: 240,
    height: 360,
    borderRadius: 8,
    shadowColor: colors.ink,
    shadowOpacity: 0.18,
    shadowRadius: 24,
    shadowOffset: { width: 0, height: 10 },
  },
  wideTitle: {
    fontFamily: serif,
    fontSize: 36,
    lineHeight: 42,
    fontWeight: '600',
  },
  wideSubtitle: { fontSize: 18 },
  wideAuthors: { fontSize: 17 },
  wideEdition: { marginTop: 4 },
});
