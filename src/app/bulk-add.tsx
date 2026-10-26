import Ionicons from '@expo/vector-icons/Ionicons';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, Image, Platform, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { Button } from '../components/Button';
import { DetailHeader, useDetailNav, useIsWide, usePageStyle } from '../components/layout';
import { SignInPrompt } from '../components/SignInPrompt';
import { colors, radius, typeScale, ui } from '../components/theme';
import { useAuth } from '../lib/auth';
import { displayCoverUrl } from '../lib/imageUrls';
import { countStates, isCompleteScan, SCAN_SETTLE_MS, useBulkAdd, type BulkItem, type ScanResult } from '../lib/bulkAdd';
import type { Shelf } from '../lib/types';

const SHELVES: { value: Shelf; label: string }[] = [
  { value: 'library', label: 'Library' },
  { value: 'wishlist', label: 'Wishlist' },
];

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/**
 * Adds a stack of books in one go. A Bluetooth or USB barcode scanner types each ISBN into the
 * scan box like a keyboard; every scan is looked up and joins the list, and one button adds them all.
 */
export default function BulkAddScreen() {
  const { session } = useAuth();
  const userId = session?.user.id;
  const wide = useIsWide();
  const page = usePageStyle('regular');
  // Opened from Search on computers and from Scan on phones.
  const parent = wide ? ({ label: 'Search', href: '/search' } as const) : ({ label: 'Scan', href: '/scan' } as const);
  useDetailNav(parent);
  const { items, adding, scan, remove, retry, addAll, clearAdded } = useBulkAdd(userId);
  const [text, setText] = useState('');
  const [focused, setFocused] = useState(false);
  const [shelf, setShelf] = useState<Shelf>('library');
  const [feedback, setFeedback] = useState<{ text: string; error?: boolean } | null>(null);
  const input = useRef<TextInput>(null);

  // Scanners that don't press Enter: take a whole ISBN-13 once the characters stop arriving.
  useEffect(() => {
    if (!isCompleteScan(text)) return;
    const timer = setTimeout(() => take(text), SCAN_SETTLE_MS);
    return () => clearTimeout(timer);
    // take reads the latest state each render; only new text should restart the wait.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [text]);

  function take(value: string) {
    setText('');
    const result = scan(value);
    if (result.kind === 'queued') setFeedback(describe(result, items));
    // Keep the box ready for the next book, even after a tap elsewhere.
    input.current?.focus();
  }

  if (!session) return <SignInPrompt what="bulk add" />;

  const counts = countStates(items);
  const target = shelf === 'library' ? 'your library' : 'your wishlist';

  async function onAddAll() {
    const { added, failed } = await addAll(shelf);
    setFeedback(
      failed
        ? { text: `Added ${plural(added, 'book')} to ${target}. ${plural(failed, 'book')} couldn't be added.`, error: true }
        : { text: `Added ${plural(added, 'book')} to ${target}.` },
    );
    input.current?.focus();
  }

  const header = (
    <View style={styles.header}>
      <DetailHeader title="Bulk add" parent={parent} />
      <Text style={ui.subtitle}>
        Scan books one after another with a Bluetooth or USB barcode scanner, or type their ISBNs. Each book is looked
        up and added to the list below. Nothing is saved until you add them.
      </Text>

      <Pressable onPress={() => input.current?.focus()} style={[ui.input, styles.field, focused && styles.focused]}>
        <Ionicons name="barcode-outline" size={22} color={focused ? colors.primary : colors.muted} />
        <TextInput
          ref={input}
          style={styles.input}
          accessibilityLabel="Scan or type an ISBN"
          placeholder="Scan or type an ISBN"
          placeholderTextColor={colors.muted}
          value={text}
          onChangeText={setText}
          onSubmitEditing={() => take(text)}
          submitBehavior="submit"
          blurOnSubmit={false}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          autoFocus
          autoCorrect={false}
          autoCapitalize="none"
          keyboardType="number-pad"
          returnKeyType="done"
        />
      </Pressable>
      <Pressable onPress={() => input.current?.focus()} disabled={focused} testID="scan-ready">
        <View style={styles.ready}>
          <View style={[styles.dot, { backgroundColor: focused ? colors.success : colors.border }]} />
          <Text style={[ui.subtitle, styles.readyText]}>
            {focused ? 'Ready for the next scan' : 'Paused. Tap the scan box to keep scanning.'}
          </Text>
        </View>
      </Pressable>

      {feedback && (
        <Text style={[ui.body, feedback.error && { color: colors.danger }]} accessibilityLiveRegion="polite">
          {feedback.text}
        </Text>
      )}

      <View style={styles.addRow}>
        <View style={styles.segment} accessibilityRole="radiogroup">
          {SHELVES.map((s) => {
            const active = shelf === s.value;
            return (
              <Pressable
                key={s.value}
                accessibilityRole="radio"
                accessibilityState={{ selected: active }}
                onPress={() => setShelf(s.value)}
                style={[styles.segmentItem, active && styles.segmentActive]}
              >
                <Text style={[ui.body, active && styles.segmentActiveText]}>{s.label}</Text>
              </Pressable>
            );
          })}
        </View>
        <View style={wide ? undefined : { alignSelf: 'stretch' }}>
          <Button
            title={counts.ready ? `Add ${plural(counts.ready, 'book')} to ${target}` : 'Add books'}
            onPress={onAddAll}
            disabled={!counts.ready}
            loading={adding}
          />
        </View>
      </View>

      {items.length > 0 && (
        <View style={styles.summary}>
          <Text style={[ui.subtitle, { flex: 1 }]}>{summarize(counts)}</Text>
          {counts.added > 0 && !adding && (
            <Pressable onPress={clearAdded} hitSlop={8}>
              <Text style={styles.link}>Clear added</Text>
            </Pressable>
          )}
        </View>
      )}
    </View>
  );

  return (
    <FlatList
      style={ui.screen}
      contentContainerStyle={[ui.content, wide && page, wide && styles.wideContent]}
      data={items}
      keyExtractor={(item) => item.isbn}
      ListHeaderComponent={header}
      keyboardShouldPersistTaps="handled"
      renderItem={({ item }) => (
        <ScannedRow item={item} onRemove={() => remove(item.isbn)} onRetry={() => retry(item.isbn)} disabled={adding} />
      )}
      ListEmptyComponent={<Text style={ui.empty}>Scanned books will appear here.</Text>}
    />
  );
}

/** What the line under the scan box says after a scan. */
function describe(result: Extract<ScanResult, { kind: 'queued' }>, before: BulkItem[]): { text: string; error?: boolean } {
  const parts: string[] = [];
  if (result.isbns.length) parts.push(result.isbns.length === 1 ? `Scanned ${result.isbns[0]}.` : `Scanned ${result.isbns.length} books.`);
  for (const isbn of result.duplicates) {
    const title = before.find((i) => i.isbn === isbn)?.edition?.title;
    parts.push(title ? `${title} is already in the list.` : `${isbn} is already in the list.`);
  }
  if (result.invalid.length) {
    parts.push(`${result.invalid.join(', ')} ${result.invalid.length === 1 ? "isn't" : "aren't"} a book ISBN. Book barcodes start with 978 or 979.`);
  }
  return { text: parts.join(' '), error: !result.isbns.length };
}

function summarize(c: ReturnType<typeof countStates>): string {
  return [
    c.looking + c.adding && `${c.looking + c.adding} working`,
    c.ready && `${c.ready} ready to add`,
    c.added && `${c.added} added`,
    c.owned && `${c.owned} already yours`,
    c.notFound && `${c.notFound} not found`,
    c.failed && `${c.failed} failed`,
  ]
    .filter(Boolean)
    .join(' · ');
}

function stateText(item: BulkItem): string {
  switch (item.state) {
    case 'looking':
      return 'Looking up…';
    case 'ready':
      return 'Ready to add';
    case 'owned':
      return item.ownedShelf === 'wishlist' ? 'Already on your wishlist' : 'Already in your library';
    case 'notFound':
      return 'No book found for this ISBN';
    case 'failed':
      return item.failedAt === 'add' ? `Couldn't add: ${item.error}` : "Couldn't look this up";
    case 'adding':
      return 'Adding…';
    case 'added':
      return item.ownedShelf === 'wishlist' ? 'Added to your wishlist' : 'Added to your library';
  }
}

function ScannedRow({ item, onRemove, onRetry, disabled }: { item: BulkItem; onRemove: () => void; onRetry: () => void; disabled: boolean }) {
  const { edition } = item;
  const title = edition?.title ?? item.isbn;
  const muted = item.state === 'owned' || item.state === 'notFound';
  const good = item.state === 'added';
  const cover = displayCoverUrl(edition?.cover_url);
  return (
    <View style={[styles.row, muted && { opacity: 0.6 }]} testID={`scanned-${item.isbn}`}>
      {cover ? (
        <Image source={{ uri: cover }} style={styles.cover} />
      ) : (
        <View style={[styles.cover, styles.placeholder]}>
          {item.state === 'looking' ? <ActivityIndicator size="small" color={colors.primary} /> : <Ionicons name="book-outline" size={18} color={colors.muted} />}
        </View>
      )}
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={styles.title} numberOfLines={2}>
          {title}
        </Text>
        {edition && edition.authors.length > 0 && (
          <Text style={ui.subtitle} numberOfLines={1}>
            {edition.authors.join(', ')}
          </Text>
        )}
        <Text style={[styles.state, good && { color: colors.success }, item.state === 'failed' && { color: colors.danger }]}>
          {stateText(item)}
        </Text>
      </View>
      {item.state === 'failed' && (
        <Pressable onPress={onRetry} hitSlop={8} disabled={disabled}>
          <Text style={styles.link}>Retry</Text>
        </Pressable>
      )}
      {item.state !== 'adding' && item.state !== 'added' && (
        <Pressable onPress={onRemove} hitSlop={8} disabled={disabled} accessibilityLabel={`Remove ${title} from the list`}>
          <Ionicons name="close" size={20} color={colors.muted} />
        </Pressable>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  wideContent: { paddingTop: 0 },
  header: { gap: 12, marginBottom: 4 },
  field: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 14 },
  focused: { borderColor: colors.primary },
  // The field draws the focus ring, so the input's own outline is turned off on web.
  input: {
    flex: 1,
    fontSize: typeScale.input,
    color: colors.text,
    padding: 0,
    ...(Platform.OS === 'web' ? ({ outlineStyle: 'none' } as object) : null),
  },
  ready: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  readyText: { fontSize: typeScale.body },
  dot: { width: 10, height: 10, borderRadius: 5 },
  addRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  segment: { flexDirection: 'row', borderWidth: 1, borderColor: colors.border, borderRadius: radius.small, overflow: 'hidden' },
  segmentItem: { paddingHorizontal: 16, paddingVertical: 10, backgroundColor: colors.surface },
  segmentActive: { backgroundColor: colors.primary },
  segmentActiveText: { color: colors.primaryText, fontWeight: '600' },
  summary: { flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 4 },
  link: { color: colors.primary, fontWeight: '600', fontSize: typeScale.body },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 10,
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: radius.small,
    marginBottom: 8,
  },
  cover: { width: 40, height: 60, borderRadius: 4, backgroundColor: colors.tint },
  placeholder: { alignItems: 'center', justifyContent: 'center' },
  title: { fontSize: typeScale.item, fontWeight: '600', color: colors.text },
  state: { fontSize: typeScale.fine, color: colors.muted },
});
