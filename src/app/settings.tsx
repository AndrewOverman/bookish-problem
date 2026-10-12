import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { ShelfPreview } from '../components/bookshelf/ShelfPreview';
import { pageStyle, useIsWide } from '../components/layout';
import { SignInPrompt } from '../components/SignInPrompt';
import { colors, ui } from '../components/theme';
import { useAuth } from '../lib/auth';
import { useShelfDisplay } from '../lib/preferences';
import type { ShelfDisplay } from '../lib/types';

const OPTIONS: { value: ShelfDisplay; title: string; detail: string }[] = [
  { value: 'spines', title: 'Spines', detail: 'Books stand side by side, showing their spines.' },
  { value: 'covers', title: 'Covers', detail: 'Books face out, showing their front covers.' },
  { value: 'list', title: 'List', detail: 'One book per row, with its cover, author, rating and tags.' },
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
      <Text style={ui.subtitle}>How books look in your library and your friends’ libraries.</Text>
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
            <ShelfPreview display={o.value} />
            <View style={{ gap: 2 }}>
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
  option: { gap: 12 },
  selected: { borderColor: colors.primary, borderWidth: 2 },
});
