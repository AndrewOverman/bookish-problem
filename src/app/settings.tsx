import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { CoverFace, SpineFace } from '../components/bookshelf/BookFaces';
import { pageStyle, useIsWide } from '../components/layout';
import { SignInPrompt } from '../components/SignInPrompt';
import { colors, ui } from '../components/theme';
import { useAuth } from '../lib/auth';
import { useShelfDisplay } from '../lib/preferences';
import type { Book, ShelfDisplay } from '../lib/types';

// Placeholder books for the little previews on each option.
const sample = (title: string, isbn13: string, page_count: number): Book => ({
  id: isbn13,
  isbn13,
  isbn10: null,
  title,
  subtitle: null,
  authors: ['A. Author'],
  publisher: null,
  published_date: null,
  edition_name: null,
  format: null,
  page_count,
  cover_url: null,
  work_key: null,
  open_library_key: null,
  google_books_id: null,
});
const SAMPLES = [sample('Dune', '1', 600), sample('Emma', '2', 380), sample('Kindred', '3', 260)];

const OPTIONS: { value: ShelfDisplay; title: string; detail: string }[] = [
  { value: 'spines', title: 'Spines', detail: 'Books stand side by side, showing their spines.' },
  { value: 'covers', title: 'Covers', detail: 'Books face out, showing their front covers.' },
];

export default function SettingsScreen() {
  const { session } = useAuth();
  const { display, setDisplay } = useShelfDisplay(session?.user.id);
  const [error, setError] = useState<string | null>(null);
  const wide = useIsWide();

  if (!session) return <SignInPrompt what="your settings" />;

  const choose = (value: ShelfDisplay) => {
    setError(null);
    setDisplay(value).catch((e) => setError(e instanceof Error ? e.message : String(e)));
  };

  return (
    <ScrollView
      style={ui.screen}
      contentContainerStyle={wide ? [ui.content, pageStyle('narrow', true), styles.wideContent] : ui.content}
    >
      <Text style={styles.heading}>Bookshelf</Text>
      <Text style={ui.subtitle}>How books look on your shelves and your friends’ shelves.</Text>
      {OPTIONS.map((o) => {
        const selected = display === o.value;
        return (
          <Pressable
            key={o.value}
            onPress={() => choose(o.value)}
            accessibilityRole="radio"
            accessibilityState={{ checked: selected }}
            style={[ui.card, styles.option, selected && styles.selected]}
          >
            <View style={styles.preview}>
              {SAMPLES.map((b) =>
                o.value === 'spines' ? (
                  <SpineFace key={b.id} book={b} width={18 + (b.page_count ?? 0) / 40} height={64} />
                ) : (
                  <CoverFace key={b.id} book={b} width={40} height={60} />
                ),
              )}
            </View>
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={[ui.body, { fontWeight: '700' }]}>{o.title}</Text>
              <Text style={ui.subtitle}>{o.detail}</Text>
            </View>
          </Pressable>
        );
      })}
      {error ? <Text style={{ color: colors.danger }}>Couldn’t save: {error}</Text> : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  wideContent: { paddingTop: 32 },
  heading: { fontSize: 13, fontWeight: '700', color: colors.muted, textTransform: 'uppercase', letterSpacing: 0.6 },
  option: { flexDirection: 'row', alignItems: 'center', gap: 16 },
  selected: { borderColor: colors.primary, borderWidth: 2 },
  preview: { flexDirection: 'row', alignItems: 'flex-end', gap: 3, width: 132 },
});
