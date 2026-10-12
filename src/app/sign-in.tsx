import { router } from 'expo-router';
import { useState } from 'react';
import { Text, TextInput, View } from 'react-native';

import { Button } from '../components/Button';
import { colors, ui } from '../components/theme';
import { supabase } from '../lib/supabase';

export default function SignInScreen() {
  const [mode, setMode] = useState<'sign-in' | 'sign-up'>('sign-in');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [username, setUsername] = useState('');
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  async function submit() {
    setLoading(true);
    setMessage(null);
    const result =
      mode === 'sign-in'
        ? await supabase.auth.signInWithPassword({ email, password })
        : await supabase.auth.signUp({
            email,
            password,
            options: { data: { username: username.trim().toLowerCase() } },
          });
    setLoading(false);
    if (result.error) return setMessage(result.error.message);
    if (!result.data.session) return setMessage('Check your email to confirm your account, then sign in.');
    router.back();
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
