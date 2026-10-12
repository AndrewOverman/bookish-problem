import { router } from 'expo-router';
import { useState } from 'react';
import { Text, TextInput, View } from 'react-native';

import { Button } from '../components/Button';
import { ResendConfirmation } from '../components/ResendConfirmation';
import { colors, ui } from '../components/theme';
import { confirmRedirectUrl } from '../lib/emailConfirmation';
import { supabase } from '../lib/supabase';

export default function SignInScreen() {
  const [mode, setMode] = useState<'sign-in' | 'sign-up'>('sign-in');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [username, setUsername] = useState('');
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  // Set when the account exists but its email isn't confirmed yet.
  const [unconfirmed, setUnconfirmed] = useState<'just-signed-up' | 'not-confirmed' | null>(null);

  async function submit() {
    setLoading(true);
    setMessage(null);
    setUnconfirmed(null);
    const result =
      mode === 'sign-in'
        ? await supabase.auth.signInWithPassword({ email, password })
        : await supabase.auth.signUp({
            email,
            password,
            options: {
              data: { username: username.trim().toLowerCase() },
              emailRedirectTo: confirmRedirectUrl(),
            },
          });
    setLoading(false);
    if (result.error?.code === 'email_not_confirmed') return setUnconfirmed('not-confirmed');
    if (result.error) return setMessage(result.error.message);
    if (!result.data.session) return setUnconfirmed('just-signed-up');
    router.back();
  }

  if (unconfirmed) {
    return (
      <View style={[ui.screen, ui.content]}>
        <Text style={ui.title}>{unconfirmed === 'just-signed-up' ? 'Check your email' : 'Confirm your email first'}</Text>
        <Text style={ui.body}>
          {unconfirmed === 'just-signed-up' ? 'We sent a confirmation link to ' : 'Your account is waiting on the link we sent to '}
          <Text style={{ fontWeight: '600' }}>{email.trim()}</Text>. Open it on this device and you’ll come straight
          back to Bookish Problem, signed in.
        </Text>
        <Text style={ui.subtitle}>Can’t find it? Check your spam folder, or send a new one.</Text>
        <ResendConfirmation email={email} />
        <Button
          variant="secondary"
          title="Back to sign in"
          onPress={() => {
            setUnconfirmed(null);
            setMode('sign-in');
          }}
        />
      </View>
    );
  }

  return (
    <View style={[ui.screen, ui.content]}>
      <Text style={ui.title}>{mode === 'sign-in' ? 'Welcome back' : 'Create your account'}</Text>
      <TextInput style={ui.input} placeholder="Email" placeholderTextColor={colors.muted} autoCapitalize="none" keyboardType="email-address" value={email} onChangeText={setEmail} />
      <TextInput style={ui.input} placeholder="Password" placeholderTextColor={colors.muted} secureTextEntry value={password} onChangeText={setPassword} />
      {mode === 'sign-up' && (
        <TextInput
          style={ui.input}
          placeholder="Username (friends find you by this)"
          placeholderTextColor={colors.muted}
          autoCapitalize="none"
          value={username}
          onChangeText={setUsername}
        />
      )}
      {message && <Text style={{ color: colors.danger }}>{message}</Text>}
      <Button title={mode === 'sign-in' ? 'Sign in' : 'Sign up'} onPress={submit} loading={loading} />
      <Button
        variant="secondary"
        title={mode === 'sign-in' ? 'New here? Create an account' : 'Have an account? Sign in'}
        onPress={() => setMode(mode === 'sign-in' ? 'sign-up' : 'sign-in')}
      />
    </View>
  );
}
