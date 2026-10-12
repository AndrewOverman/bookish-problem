import { useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Image, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { Button } from '../../components/Button';
import { colors, ui } from '../../components/theme';
import { useAuth } from '../../lib/auth';
import { lookupIsbn } from '../../lib/bookApi';
import { addToShelf, getUserBookByIsbn, removeUserBook, setReadingStatus, updateUserBook } from '../../lib/collection';
import { parseEditionParam } from '../../lib/edition';
import { isSupabaseConfigured } from '../../lib/supabase';
import { READING_STATUS_LABELS, type Edition, type ReadingStatus, type Shelf, type UserBook } from '../../lib/types';

const STATUSES = Object.keys(READING_STATUS_LABELS) as ReadingStatus[];

export default function BookScreen() {
  const { isbn, edition: editionParam } = useLocalSearchParams<{ isbn: string; edition?: string }>();
  const { session } = useAuth();
  const userId = session?.user.id;

  const [linkedEdition] = useState(() => parseEditionParam(editionParam));
  const [edition, setEdition] = useState<Edition | null>(linkedEdition);
  const [loading, setLoading] = useState(!linkedEdition);
  const [owned, setOwned] = useState<UserBook | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (linkedEdition) return;
    lookupIsbn(isbn)
      .then(setEdition)
      .catch(() => setError("Couldn't look up this ISBN."))
      .finally(() => setLoading(false));
  }, [isbn, linkedEdition]);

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
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  if (loading) return <ActivityIndicator style={{ marginTop: 32 }} color={colors.primary} />;
  if (!edition) return <Text style={ui.empty}>{error ?? `No book found for ISBN ${isbn}.`}</Text>;

  const shelve = (shelf: Shelf) => act(() => addToShelf(userId!, edition, shelf));

  return (
    <ScrollView style={ui.screen} contentContainerStyle={ui.content}>
      <View style={styles.header}>
        {edition.cover_url ? <Image source={{ uri: edition.cover_url }} style={styles.cover} /> : null}
        <View style={{ flex: 1, gap: 4 }}>
          <Text style={ui.title}>{edition.title}</Text>
          {edition.subtitle ? <Text style={ui.subtitle}>{edition.subtitle}</Text> : null}
          <Text style={ui.body}>{edition.authors.join(', ')}</Text>
          {edition.edition_name ? <Text style={styles.edition}>{edition.edition_name}</Text> : null}
        </View>
      </View>

      <View style={ui.card}>
        {[
          ['Publisher', edition.publisher],
          ['Published', edition.published_date],
          ['Format', edition.format],
          ['Pages', edition.page_count?.toString()],
          ['ISBN-13', edition.isbn13],
          ['ISBN-10', edition.isbn10],
        ]
          .filter(([, v]) => v)
          .map(([label, value]) => (
            <Text key={label} style={ui.body}>
              <Text style={{ color: colors.muted }}>{label}: </Text>
              {value}
            </Text>
          ))}
      </View>

      {error && <Text style={{ color: colors.danger }}>{error}</Text>}

      {!isSupabaseConfigured || !userId ? (
        <Text style={ui.subtitle}>Sign in to add this book to your library or wishlist.</Text>
      ) : !owned ? (
        <>
          <Button title="Add to library" onPress={() => shelve('library')} loading={busy} />
          <Button title="Add to wishlist" variant="secondary" onPress={() => shelve('wishlist')} disabled={busy} />
        </>
      ) : owned.shelf === 'wishlist' ? (
        <>
          <Text style={ui.subtitle}>On your wishlist</Text>
          <Button title="I got it: move to library" onPress={() => act(() => updateUserBook(owned.id, { shelf: 'library' }))} loading={busy} />
          <Button title="Remove from wishlist" variant="danger" onPress={() => act(() => removeUserBook(owned.id))} disabled={busy} />
        </>
      ) : (
        <>
          <Text style={ui.subtitle}>In your library · reading status</Text>
          <View style={styles.statuses}>
            {STATUSES.map((s) => (
              <Pressable
                key={s}
                disabled={busy}
                onPress={() => act(() => setReadingStatus(owned, s))}
                style={[styles.status, owned.reading_status === s && styles.statusActive]}
              >
                <Text style={[ui.body, owned.reading_status === s && { color: colors.primaryText, fontWeight: '600' }]}>
                  {READING_STATUS_LABELS[s]}
                </Text>
              </Pressable>
            ))}
          </View>
          <Button title="Remove from library" variant="danger" onPress={() => act(() => removeUserBook(owned.id))} disabled={busy} />
        </>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', gap: 16 },
  cover: { width: 110, height: 165, borderRadius: 6, backgroundColor: colors.border },
  edition: { color: colors.primary, fontWeight: '600' },
  statuses: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  status: { borderWidth: 1, borderColor: colors.border, borderRadius: 16, paddingHorizontal: 12, paddingVertical: 8, backgroundColor: colors.surface },
  statusActive: { backgroundColor: colors.primary, borderColor: colors.primary },
});
