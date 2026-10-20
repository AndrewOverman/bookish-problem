import * as Linking from 'expo-linking';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useState, type ReactNode } from 'react';
import { ActivityIndicator, Platform, Text, TextInput, View } from 'react-native';

import { Button } from '../../components/Button';
import { ResendConfirmation } from '../../components/ResendConfirmation';
import { colors, ui } from '../../components/theme';
import { completeConfirmation, type ConfirmResult } from '../../lib/emailConfirmation';
import { friendlyError } from '../../lib/errors';
import { PASSWORD_MIN, setNewPassword } from '../../lib/profile';

const TITLES = { signup: 'Confirm email', 'email-change': 'Change email', recovery: 'Reset password' } as const;

/**
 * Opened by the links in emails from Supabase: sign-up confirmation, and (with ?flow=) email
 * change and password reset.
 */
export default function ConfirmEmailScreen() {
  const params = useLocalSearchParams<{ flow?: string }>();
  const flow = params.flow === 'email-change' || params.flow === 'recovery' ? params.flow : 'signup';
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

  const header = <Stack.Screen options={{ title: TITLES[flow] }} />;

  if (!result) {
    return (
      <View style={[ui.screen, ui.content, { justifyContent: 'center', alignItems: 'center' }]}>
        {header}
        <ActivityIndicator color={colors.primary} />
        <Text style={ui.subtitle}>{flow === 'recovery' ? 'Opening your reset link…' : 'Confirming your email…'}</Text>
      </View>
    );
  }

  if (result.ok && flow === 'recovery') return <NewPasswordForm header={header} />;

  if (result.ok && flow === 'email-change') {
    return (
      <View style={[ui.screen, ui.content, { justifyContent: 'center' }]}>
        {header}
        <Text style={[ui.title, { textAlign: 'center' }]}>{result.notice ? 'One more step' : 'Email changed'}</Text>
        <Text style={[ui.subtitle, { textAlign: 'center' }]}>
          {result.notice ?? 'Your account now uses your new email. Sign in with it from now on.'}
        </Text>
        <Button title="Back to my profile" onPress={() => router.replace('/profile')} />
      </View>
    );
  }

  if (result.ok) {
    return (
      <View style={[ui.screen, ui.content, { justifyContent: 'center' }]}>
        {header}
        <Text style={[ui.title, { textAlign: 'center' }]}>Welcome to Bookish Problem</Text>
        <Text style={[ui.subtitle, { textAlign: 'center' }]}>Your email is confirmed and you’re signed in, ready to start your library.</Text>
        <Button title="Go to my library" onPress={() => router.replace('/')} />
      </View>
    );
  }

  // The email's link was good, but it can only sign someone in where the email was asked for.
  if (result.otherDevice && flow !== 'recovery') {
    return (
      <View style={[ui.screen, ui.content, { justifyContent: 'center' }]}>
        {header}
        <Text style={[ui.title, { textAlign: 'center' }]}>Sign in to carry on</Text>
        <Text style={[ui.subtitle, { textAlign: 'center' }]}>
          {flow === 'signup'
            ? 'If this link came from your confirmation email, your email is confirmed. Sign in to start your library.'
            : 'If this link came from your email change, the change is done. Sign in with your new email.'}
        </Text>
        <Button title="Sign in" onPress={() => router.replace('/sign-in')} />
      </View>
    );
  }

  if (flow !== 'signup') {
    return (
      <View style={[ui.screen, ui.content, { justifyContent: 'center' }]}>
        {header}
        <Text style={ui.title}>{result.expired ? 'This link has expired' : 'This link didn’t work'}</Text>
        <Text style={ui.subtitle}>
          {result.expired ? 'Links in our emails only work once and expire after a while.' : result.message}{' '}
          {flow === 'recovery'
            ? 'Ask for a new reset email from the sign-in screen.'
            : 'Sign in and change your email again from your profile.'}
        </Text>
        <Button title="Back to sign in" onPress={() => router.replace('/sign-in')} />
      </View>
    );
  }

  return (
    <View style={[ui.screen, ui.content, { justifyContent: 'center' }]}>
      {header}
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

/** After opening a password reset link the user is signed in; this sets their new password. */
function NewPasswordForm({ header }: { header: ReactNode }) {
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const ready = password.length >= PASSWORD_MIN && confirm === password;

  async function save() {
    setError(null);
    setSaving(true);
    try {
      await setNewPassword(password);
      setDone(true);
    } catch (e) {
      setError(friendlyError(e));
    } finally {
      setSaving(false);
    }
  }

  if (done) {
    return (
      <View style={[ui.screen, ui.content, { justifyContent: 'center' }]}>
        {header}
        <Text style={[ui.title, { textAlign: 'center' }]}>Password changed</Text>
        <Text style={[ui.subtitle, { textAlign: 'center' }]}>You’re signed in. Use your new password next time.</Text>
        <Button title="Go to my library" onPress={() => router.replace('/')} />
      </View>
    );
  }

  return (
    <View style={[ui.screen, ui.content, { justifyContent: 'center' }]}>
      {header}
      <Text style={ui.title}>Pick a new password</Text>
      <Text style={ui.subtitle}>At least {PASSWORD_MIN} characters.</Text>
      <TextInput
        style={ui.input}
        placeholder="New password"
        accessibilityLabel="New password"
        placeholderTextColor={colors.muted}
        secureTextEntry
        autoComplete="new-password"
        value={password}
        onChangeText={setPassword}
      />
      <TextInput
        style={ui.input}
        placeholder="Confirm new password"
        accessibilityLabel="Confirm new password"
        placeholderTextColor={colors.muted}
        secureTextEntry
        autoComplete="new-password"
        value={confirm}
        onChangeText={setConfirm}
        onSubmitEditing={ready ? save : undefined}
      />
      {confirm.length > 0 && confirm !== password ? (
        <Text style={{ color: colors.danger }}>The passwords don’t match.</Text>
      ) : null}
      {error ? <Text style={{ color: colors.danger }}>{error}</Text> : null}
      <Button title="Save new password" onPress={save} loading={saving} disabled={!ready} />
    </View>
  );
}
