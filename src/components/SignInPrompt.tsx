import { router } from 'expo-router';
import { StyleSheet, Text, View } from 'react-native';

import { useAuth } from '../lib/auth';
import { isSupabaseConfigured } from '../lib/supabase';
import { Button } from './Button';
import { Page, PageHeader, useIsWide } from './layout';
import { ui } from './theme';

/**
 * Asks signed-out visitors to sign in. `title` is the page's title, shown the same way as when
 * signed in (wide screens draw it in the page rather than the navigation header).
 */
export function SignInPrompt({ what, title }: { what: string; title?: string }) {
  const { loading } = useAuth();
  const wide = useIsWide();
  // The saved session is still being read; showing the prompt now would flash it at signed-in users.
  if (loading) return <View style={ui.screen} />;
  return (
    <View style={ui.screen}>
      {title ? (
        <Page width="wide">
          <PageHeader title={title} />
        </Page>
      ) : null}
      <View style={[ui.content, styles.middle]}>
        {/* A small centered card on wide screens rather than a button spanning the window. */}
        <View style={[styles.box, wide && [ui.card, styles.wideBox]]}>
          <Text style={[ui.title, { textAlign: 'center' }]}>Sign in to see {what}</Text>
          {isSupabaseConfigured ? (
            <Button title="Sign in" onPress={() => router.push('/sign-in')} />
          ) : (
            <Text style={[ui.subtitle, { textAlign: 'center' }]}>
              Accounts aren’t set up yet. Add your Supabase URL and anon key to .env (see PLAN.md). Search and scanning
              work without an account.
            </Text>
          )}
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  middle: { flex: 1, justifyContent: 'center' },
  box: { width: '100%', maxWidth: 420, alignSelf: 'center', gap: 12 },
  wideBox: { padding: 32, gap: 20 },
});
