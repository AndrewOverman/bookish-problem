import { router } from 'expo-router';
import { StyleSheet, Text, View } from 'react-native';

import { isSupabaseConfigured } from '../lib/supabase';
import { Button } from './Button';
import { useIsWide } from './layout';
import { ui } from './theme';

export function SignInPrompt({ what }: { what: string }) {
  const wide = useIsWide();
  return (
    <View style={[ui.screen, ui.content, { justifyContent: 'center' }]}>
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
  );
}

const styles = StyleSheet.create({
  box: { width: '100%', maxWidth: 420, alignSelf: 'center', gap: 12 },
  wideBox: { padding: 32, gap: 20 },
});
