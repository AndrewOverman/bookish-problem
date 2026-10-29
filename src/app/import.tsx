import { router } from 'expo-router';
import { useState } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { Button } from '../components/Button';
import { pageStyle, useIsWide } from '../components/layout';
import { PlusUpsell } from '../components/PlusUpsell';
import { SignInPrompt } from '../components/SignInPrompt';
import { colors, radius, typeScale, ui } from '../components/theme';
import { useAuth } from '../lib/auth';
import { importLibrary, parseImport, SOURCE_NAMES, type ImportResult, type ParsedImport } from '../lib/libraryImport';
import { usePlan } from '../lib/plus';
import type { Shelf } from '../lib/types';

/** Opens the browser's file picker for one CSV file and resolves with its text, or null if cancelled. */
function pickCsvFile(): Promise<string | null> {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.csv,text/csv';
    input.onchange = () => {
      const file = input.files?.[0];
      if (!file) resolve(null);
      else file.text().then(resolve, () => resolve(null));
    };
    input.click();
  });
}

/** Import a library exported from Goodreads, The StoryGraph or this app (Plus). */
export default function ImportScreen() {
  const { session } = useAuth();
  const { unlocked, loading } = usePlan(session?.user.id);
  const wide = useIsWide();
  const [parsed, setParsed] = useState<ParsedImport | null>(null);
  const [toReadShelf, setToReadShelf] = useState<Shelf>('wishlist');
  const [progress, setProgress] = useState<number | null>(null);
  const [result, setResult] = useState<ImportResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  if (!session) return <SignInPrompt what="importing your books" title="Import" />;

  const choose = async () => {
    setError(null);
    setResult(null);
    const text = await pickCsvFile();
    if (text === null) return;
    try {
      setParsed(parseImport(text));
    } catch (e) {
      setParsed(null);
      setError(e instanceof Error ? e.message : String(e));
    }
  };

  const run = async () => {
    if (!parsed) return;
    setError(null);
    setProgress(0);
    try {
      setResult(await importLibrary(session.user.id, parsed.rows, toReadShelf, setProgress));
      setParsed(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setProgress(null);
    }
  };

  const toReadCount = parsed?.rows.filter((r) => r.toRead).length ?? 0;

  return (
    <ScrollView style={ui.screen} contentContainerStyle={[ui.content, pageStyle('narrow', wide), styles.content]}>
      <Text style={ui.title}>Import your books</Text>
      <Text style={ui.subtitle}>
        Bring your library across from Goodreads or The StoryGraph, with ratings, dates, shelves as tags and notes. Books
        you already have here are left as they are.
      </Text>

      {!loading && !unlocked ? (
        <PlusUpsell title="Importing is part of Plus" text="Start a free trial to bring your whole library across in one go." />
      ) : Platform.OS !== 'web' ? (
        <View style={[ui.card, { gap: 6 }]}>
          <Text style={[ui.body, { fontWeight: '600' }]}>Import from a computer</Text>
          <Text style={ui.subtitle}>
            Open Bookish Problem in a web browser on your computer, go to Settings, and choose Import. Your books will show up
            here straight after.
          </Text>
        </View>
      ) : result ? (
        <View style={[ui.card, { gap: 8 }]} testID="import-result">
          <Text style={[ui.body, { fontWeight: '700' }]}>
            Added {result.added} {result.added === 1 ? 'book' : 'books'}
          </Text>
          {result.alreadyHad ? <Text style={ui.subtitle}>{result.alreadyHad} you already had were left as they were.</Text> : null}
          {result.failed ? <Text style={{ color: colors.danger }}>{result.failed} couldn’t be added. Try importing again.</Text> : null}
          <View style={styles.row}>
            <Button title="Go to my library" onPress={() => router.navigate('/')} />
            <Button title="Import another file" variant="secondary" onPress={() => setResult(null)} />
          </View>
        </View>
      ) : (
        <>
          <View style={[ui.card, styles.steps]}>
            <Text style={[ui.body, { fontWeight: '600' }]}>Getting your file</Text>
            <Text style={ui.subtitle}>Goodreads: My Books › Import and export › Export library.</Text>
            <Text style={ui.subtitle}>The StoryGraph: Manage account › Export StoryGraph library.</Text>
          </View>

          {parsed ? (
            <View style={[ui.card, styles.steps]} testID="import-preview">
              <Text style={[ui.body, { fontWeight: '700' }]}>
                {parsed.rows.length} {parsed.rows.length === 1 ? 'book' : 'books'} from {SOURCE_NAMES[parsed.source]}
              </Text>
              {parsed.skipped ? <Text style={ui.subtitle}>{parsed.skipped} rows without a title will be skipped.</Text> : null}
              {toReadCount ? (
                <>
                  <Text style={ui.body}>
                    Put the {toReadCount} “to-read” {toReadCount === 1 ? 'book' : 'books'} you don’t own on:
                  </Text>
                  <View style={styles.row}>
                    {(['wishlist', 'library'] as Shelf[]).map((s) => (
                      <Pressable
                        key={s}
                        onPress={() => setToReadShelf(s)}
                        accessibilityRole="radio"
                        accessibilityState={{ checked: toReadShelf === s }}
                        style={[styles.chip, toReadShelf === s && styles.chipOn]}
                      >
                        <Text style={[styles.chipText, toReadShelf === s && styles.chipTextOn]}>
                          {s === 'wishlist' ? 'My wishlist' : 'My library, as Want to read'}
                        </Text>
                      </Pressable>
                    ))}
                  </View>
                </>
              ) : null}
              {progress !== null ? (
                <View style={styles.bar} accessibilityRole="progressbar" accessibilityValue={{ min: 0, max: 100, now: Math.round(progress * 100) }}>
                  <View style={[styles.barFill, { width: `${Math.round(progress * 100)}%` }]} />
                </View>
              ) : null}
              <View style={styles.row}>
                <Button title={`Import ${parsed.rows.length} books`} onPress={run} loading={progress !== null} />
                <Button title="Choose another file" variant="secondary" onPress={choose} disabled={progress !== null} />
              </View>
            </View>
          ) : (
            <View style={styles.row}>
              <Button title="Choose CSV file" onPress={choose} />
            </View>
          )}
        </>
      )}

      {error ? (
        <Text style={{ color: colors.danger }} accessibilityLiveRegion="polite">
          {error}
        </Text>
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { gap: 16, paddingBottom: 48 },
  steps: { gap: 6 },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 12, marginTop: 4 },
  chip: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.round,
    paddingHorizontal: 12,
    paddingVertical: 8,
    backgroundColor: colors.surface,
  },
  chipOn: { backgroundColor: colors.primary, borderColor: colors.primary },
  chipText: { fontSize: typeScale.body, color: colors.text },
  chipTextOn: { color: colors.primaryText, fontWeight: '600' },
  bar: { height: 8, borderRadius: 4, backgroundColor: colors.border, overflow: 'hidden' },
  barFill: { height: 8, backgroundColor: colors.primary },
});
