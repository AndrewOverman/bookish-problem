import * as Linking from 'expo-linking';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Platform, Text, TextInput, View } from 'react-native';

import { Button } from '../../components/Button';
import { ResendConfirmation } from '../../components/ResendConfirmation';
import { colors, ui } from '../../components/theme';
import { completeConfirmation, type ConfirmResult } from '../../lib/emailConfirmation';

/** Opened by the link in the sign-up confirmation email. */
export default function ConfirmEmailScreen() {
  const linkingUrl = Linking.useLinkingURL();
  const url = Platform.OS === 'web' && typeof window !== 'undefined' ? window.location.href : linkingUrl;
  const [result, setResult] = useState<ConfirmResult | null>(null);
  const [email, setEmail] = useState('');

  useEffect(() => {
    let active = true;
    completeConfirmation(url).then((r) => active && setResult(r));
    return () => {
      active = false;
    };
  }, [url]);

  if (!result) {
    return (
      <View style={[ui.screen, ui.content, { justifyContent: 'center', alignItems: 'center' }]}>
        <ActivityIndicator color={colors.primary} />
        <Text style={ui.subtitle}>Confirming your email…</Text>
      </View>
    );
  }

  if (result.ok) {
    return (
      <View style={[ui.screen, ui.content, { justifyContent: 'center' }]}>
        <Text style={[ui.title, { textAlign: 'center' }]}>Welcome to Bookish Problem</Text>
        <Text style={[ui.subtitle, { textAlign: 'center' }]}>Your email is confirmed and you’re signed in, ready to start your library.</Text>
        <Button title="Go to my library" onPress={() => router.replace('/')} />
      </View>
    );
  }

  return (
    <View style={[ui.screen, ui.content, { justifyContent: 'center' }]}>
      <Text style={ui.title}>{result.expired ? 'This link has expired' : 'We couldn’t confirm your email'}</Text>
      <Text style={ui.subtitle}>
        {result.expired
          ? 'Confirmation links only work once and expire after a while. Enter your email to get a new one.'
          : `${result.message} Enter your email to get a new confirmation link.`}
      </Text>
      <TextInput
        style={ui.input}
        placeholder="Email"
        placeholderTextColor={colors.muted}
        autoCapitalize="none"
        keyboardType="email-address"
        value={email}
        onChangeText={setEmail}
      />
      <ResendConfirmation email={email} />
      <Button variant="secondary" title="Back to sign in" onPress={() => router.replace('/sign-in')} />
    </View>
  );
}
