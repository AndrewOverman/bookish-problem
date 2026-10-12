import { router } from 'expo-router';
import { Text, View } from 'react-native';

import { isSupabaseConfigured } from '../lib/supabase';
import { Button } from './Button';
import { ui } from './theme';

export function SignInPrompt({ what }: { what: string }) {
  return (
    <View style={[ui.screen, ui.content, { justifyContent: 'center' }]}>
      <Text style={[ui.title, { textAlign: 'center' }]}>Sign in to see {what}</Text>
      {isSupabaseConfigured ? (
        <Button title="Sign in" onPress={() => router.push('/sign-in')} />
      ) : (
        <Text style={[ui.subtitle, { textAlign: 'center' }]}>
          Accounts aren't set up yet. Add your Supabase URL and anon key to .env (see PLAN.md). Search and scanning
          work without an account.
        </Text>
      )}
    </View>
  );
}
