import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';

import { ShelfPreview } from '../../components/bookshelf/ShelfPreview';
import { Button } from '../../components/Button';
import { PageHeader, useIsWide, usePageStyle } from '../../components/layout';
import { ProfileLink } from '../../components/ProfileLink';
import { SignInPrompt } from '../../components/SignInPrompt';
import { colors, ui } from '../../components/theme';
import { useAuth } from '../../lib/auth';
import { friendlyError } from '../../lib/errors';
import { getActivitySharing, setActivitySharing } from '../../lib/friendActivity';
import { useShelfDisplay } from '../../lib/preferences';
import { supabase } from '../../lib/supabase';
import type { ShelfDisplay } from '../../lib/types';

const OPTIONS: { value: ShelfDisplay; title: string; detail: string }[] = [
  { value: 'spines', title: 'Spines', detail: 'Books stand side by side, showing their spines.' },
  { value: 'covers', title: 'Covers', detail: 'Books face out, showing their front covers.' },
  { value: 'list', title: 'List', detail: 'One book per row, with its rating and tags.' },
];

export default function SettingsScreen() {
  const { session } = useAuth();
  const { display, setDisplay } = useShelfDisplay(session?.user.id);
  const [error, setError] = useState<string | null>(null);
  const wide = useIsWide();
  const page = usePageStyle('narrow');
  const userId = session?.user.id;
  // Undefined while loading; null when the setting couldn't be read.
  const [sharing, setSharing] = useState<boolean | null | undefined>(undefined);

  useEffect(() => {
    if (!userId) return;
    let cancelled = false;
    getActivitySharing(userId).then((share) => {
      if (!cancelled) setSharing(share);
    });
    return () => {
      cancelled = true;
    };
  }, [userId]);

  if (!session) return <SignInPrompt what="your settings" title="Settings" />;

  const choose = (value: ShelfDisplay) => {
    setError(null);
    setDisplay(value).catch((e) => setError(friendlyError(e)));
  };

  const toggleSharing = (share: boolean) => {
    const previous = sharing;
    setError(null);
    setSharing(share);
    setActivitySharing(session.user.id, share).catch((e) => {
      setSharing(previous);
      setError(friendlyError(e));
    });
  };

  return (
    <ScrollView
      style={ui.screen}
      contentContainerStyle={wide ? [ui.content, page, styles.wideContent] : ui.content}
    >
      <PageHeader title="Settings" />
      {/* Wide screens open Profile from the sidebar instead. */}
      {!wide && <ProfileLink onPress={() => router.push('/profile')} />}
      <Text style={[styles.heading, !wide && styles.section]}>Bookshelf</Text>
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
      <Text style={[styles.heading, styles.section]}>Friends</Text>
      <View style={[ui.card, styles.switchRow]}>
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={[ui.body, { fontWeight: '700' }]}>Share my reading activity</Text>
          <Text style={ui.subtitle}>Friends see a short note when you start or finish a book.</Text>
        </View>
        {/* Hidden until the real value loads, so it never shows on before it's known. */}
        {typeof sharing === 'boolean' ? (
          <Switch
            value={sharing}
            onValueChange={toggleSharing}
            accessibilityLabel="Share my reading activity"
            trackColor={{ true: colors.primary, false: colors.border }}
            thumbColor={colors.surface}
          />
        ) : sharing === undefined ? (
          <ActivityIndicator color={colors.primary} />
        ) : null}
      </View>
      {sharing === null ? <Text style={ui.subtitle}>This setting isn’t available right now. Please try again later.</Text> : null}
      {error ? <Text style={{ color: colors.danger }}>Couldn’t save. {error}</Text> : null}
      {/* Wide screens sign out from the sidebar. */}
      {!wide && (
        <View style={styles.signOut}>
          <Button title="Sign out" variant="secondary" onPress={() => void supabase.auth.signOut().then(() => router.navigate('/'))} />
        </View>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  wideContent: { paddingTop: 0, paddingBottom: 48 },
  signOut: { marginTop: 24 },
  heading: { fontSize: 13, fontWeight: '700', color: colors.muted, textTransform: 'uppercase', letterSpacing: 0.6 },
  section: { marginTop: 12 },
  option: { gap: 12 },
  switchRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  selected: { borderColor: colors.primary, borderWidth: 2 },
});
