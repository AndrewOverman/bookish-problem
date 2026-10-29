import { router, Stack, useLocalSearchParams, type Href } from 'expo-router';
import { useRef, useState } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TextInputProps,
  useWindowDimensions,
  View,
} from 'react-native';

import { Button } from '../components/Button';
import { Captcha } from '../components/Captcha';
import { ResendConfirmation } from '../components/ResendConfirmation';
import { SignInBadge, SignInHero } from '../components/SignInArt';
import { colors, fonts, radius, typeScale, ui } from '../components/theme';
import type { CaptchaHandle } from '../lib/captcha';
import { confirmRedirectUrl } from '../lib/emailConfirmation';
import { friendlyError } from '../lib/errors';
import { PASSWORD_MIN, sendPasswordReset, usernameProblem } from '../lib/profile';
import { safeNext, useSignInRequired } from '../lib/signInGate';
import { supabase } from '../lib/supabase';

const WIDE = 900;

export default function SignInScreen() {
  const [mode, setMode] = useState<'sign-in' | 'sign-up'>('sign-in');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [username, setUsername] = useState('');
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  // Set when the account exists but its email isn't confirmed yet.
  const [unconfirmed, setUnconfirmed] = useState<'just-signed-up' | 'not-confirmed' | null>(null);
  const [showPassword, setShowPassword] = useState(false);
  const captcha = useRef<CaptchaHandle>(null);
  const wide = useWindowDimensions().width >= WIDE;
  // Set when the app sent a signed-out visitor here from the page they asked for.
  const next = safeNext(useLocalSearchParams<{ next?: string }>().next);
  // Online and signed out, the app itself sends people back here, so there's nothing to go back to.
  const required = useSignInRequired();
  const close = () => leave(next);

  // Optional: left blank, the account gets a generated username that can be changed on Profile.
  const cleanUsername = username.trim().toLowerCase();
  const badUsername = mode === 'sign-up' && cleanUsername ? usernameProblem(cleanUsername) : null;

  async function submit() {
    setMessage(null);
    setInfo(null);
    setUnconfirmed(null);
    // The database rejects these with a vague "Database error saving new user", so catch them first.
    if (badUsername) return setMessage(badUsername);
    if (mode === 'sign-up' && password.length < PASSWORD_MIN) {
      return setMessage(`Use at least ${PASSWORD_MIN} characters for your password.`);
    }
    setLoading(true);
    let captchaToken: string | undefined;
    try {
      captchaToken = await captcha.current?.getToken();
    } catch (e) {
      setLoading(false);
      return setMessage(friendlyError(e));
    }
    const result =
      mode === 'sign-in'
        ? await supabase.auth.signInWithPassword({ email, password, options: { captchaToken } })
        : await supabase.auth.signUp({
            email,
            password,
            options: {
              data: cleanUsername ? { username: cleanUsername } : {},
              emailRedirectTo: confirmRedirectUrl(),
              captchaToken,
            },
          });
    setLoading(false);
    if (result.error?.code === 'email_not_confirmed') return setUnconfirmed('not-confirmed');
    if (result.error) return setMessage(signUpError(mode, result.error.message));
    if (!result.data.session) return setUnconfirmed('just-signed-up');
    close();
  }

  async function forgotPassword() {
    setMessage(null);
    setInfo(null);
    if (!email.trim()) return setMessage('Enter your email above, then tap “Forgot password?” again.');
    try {
      await sendPasswordReset(email, await captcha.current?.getToken());
      setInfo(`Sent a reset link to ${email.trim()}. Open it on this device to pick a new password.`);
    } catch (e) {
      setMessage(friendlyError(e));
    }
  }

  const signIn = mode === 'sign-in';
  // An error from the last attempt goes once the visitor starts fixing it or picks the other tab.
  const clearError = () => setMessage(null);
  function switchMode(m: 'sign-in' | 'sign-up') {
    if (m === mode) return;
    setMode(m);
    setMessage(null);
    setInfo(null);
  }

  const form = (
    <View style={styles.form}>
      <Captcha ref={captcha} />
      {!wide && <SignInBadge />}
      <View style={styles.header}>
        <Text style={styles.title}>{signIn ? 'Welcome back' : 'Start your collection'}</Text>
        <Text style={styles.subtitle}>
          {signIn ? 'Sign in to pick up where you left off.' : 'Create an account to save your library and wishlist.'}
        </Text>
      </View>

      <View style={styles.tabs} accessibilityRole="tablist">
        {(['sign-in', 'sign-up'] as const).map((m) => (
          <Pressable
            key={m}
            accessibilityRole="tab"
            accessibilityState={{ selected: mode === m }}
            onPress={() => switchMode(m)}
            style={[styles.tab, mode === m && styles.tabActive]}
          >
            <Text style={[styles.tabLabel, mode === m && styles.tabLabelActive]}>
              {m === 'sign-in' ? 'Sign in' : 'Create account'}
            </Text>
          </Pressable>
        ))}
      </View>

      <Field
        label="Email"
        placeholder="you@example.com"
        autoCapitalize="none"
        autoComplete="email"
        keyboardType="email-address"
        value={email}
        onChangeText={setEmail}
        onFocus={clearError}
      />
      <Field
        label="Password"
        placeholder={signIn ? 'Your password' : `At least ${PASSWORD_MIN} characters`}
        autoComplete={signIn ? 'current-password' : 'new-password'}
        secureTextEntry={!showPassword}
        value={password}
        onChangeText={setPassword}
        onFocus={clearError}
        onSubmitEditing={signIn ? submit : undefined}
        accessory={
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={showPassword ? 'Hide password' : 'Show password'}
            onPress={() => setShowPassword(!showPassword)}
            hitSlop={8}
          >
            <Text style={styles.accessory}>{showPassword ? 'Hide' : 'Show'}</Text>
          </Pressable>
        }
      />
      {!signIn && (
        <Field
          label="Username"
          hint="Optional. Friends find you by this. Lowercase letters, numbers and underscores."
          error={badUsername}
          placeholder="e.g. bookworm42"
          autoCapitalize="none"
          autoComplete="username"
          value={username}
          onChangeText={setUsername}
          onFocus={clearError}
          onSubmitEditing={submit}
        />
      )}

      {signIn && (
        <Pressable style={styles.forgot} accessibilityRole="button" onPress={forgotPassword}>
          <Text style={styles.forgotText}>Forgot password?</Text>
        </Pressable>
      )}

      {info && (
        <Text style={styles.hint} accessibilityLiveRegion="polite">
          {info}
        </Text>
      )}

      {message && (
        <View style={styles.notice} accessibilityLiveRegion="polite">
          <Text style={styles.noticeText}>{message}</Text>
        </View>
      )}

      {/* The Sign in and Create account tabs above are the one way to switch. */}
      <Button title={signIn ? 'Sign in' : 'Create account'} onPress={submit} loading={loading} />

      {!signIn && (
        <Text style={styles.terms}>
          By creating an account you agree to the{' '}
          <Text style={styles.switchLink} accessibilityRole="link" onPress={() => router.push('/legal/terms')}>
            Terms of Service
          </Text>{' '}
          and{' '}
          <Text style={styles.switchLink} accessibilityRole="link" onPress={() => router.push('/legal/privacy')}>
            Privacy Policy
          </Text>
          .
        </Text>
      )}
    </View>
  );

  const confirmPanel = unconfirmed && (
    <View style={styles.form}>
      {!wide && <SignInBadge />}
      <View style={styles.header}>
        <Text style={styles.title}>{unconfirmed === 'just-signed-up' ? 'Check your email' : 'Confirm your email first'}</Text>
        <Text style={styles.subtitle}>
          {unconfirmed === 'just-signed-up' ? 'We sent a confirmation link to ' : 'Your account is waiting on the link we sent to '}
          <Text style={styles.strong}>{email.trim()}</Text>. Open it on this device and you’ll come straight back to
          Bookish Problem, signed in.
        </Text>
      </View>
      <Text style={styles.hint}>Can’t find it? Check your spam folder, or send a new one.</Text>
      <ResendConfirmation email={email} />
      <Text style={styles.switch}>
        <Text
          style={styles.switchLink}
          onPress={() => {
            setUnconfirmed(null);
            setMode('sign-in');
          }}
        >
          Back to sign in
        </Text>
      </Text>
    </View>
  );
  const content = confirmPanel || form;

  if (wide) {
    return (
      <View style={styles.split}>
        <Stack.Screen options={{ headerShown: false }} />
        <SignInHero />
        <ScrollView style={styles.pane} contentContainerStyle={styles.paneContent}>
          {required ? null : (
            <Pressable accessibilityRole="link" onPress={close} style={styles.back}>
              <Text style={styles.backLabel}>← Back</Text>
            </Pressable>
          )}
          <View style={styles.card}>{content}</View>
        </ScrollView>
      </View>
    );
  }

  return (
    <KeyboardAvoidingView style={ui.screen} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      {/* No swiping the sheet away when the app would only bring it straight back. */}
      <Stack.Screen options={{ gestureEnabled: !required }} />
      <ScrollView contentContainerStyle={styles.phoneContent} keyboardShouldPersistTaps="handled">
        {content}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

/**
 * Sign-up fails with this when the profile can't be saved. With the format checked above,
 * the likely cause is a username someone else already has.
 */
function signUpError(mode: 'sign-in' | 'sign-up', message: string) {
  if (mode === 'sign-up' && /database error saving new user/i.test(message)) {
    return 'That username is taken. Try another one, or leave it blank and pick one later on your profile.';
  }
  return message;
}

/** After signing in: on to the page asked for, else back where the visitor came from. */
function leave(next: string | null) {
  if (next) router.replace(next as Href);
  else if (router.canGoBack()) router.back();
  else router.replace('/');
}

type FieldProps = TextInputProps & { label: string; hint?: string; error?: string | null; accessory?: React.ReactNode };

function Field({ label, hint, error, accessory, style, onFocus, onBlur, ...input }: FieldProps) {
  const [focused, setFocused] = useState(false);
  return (
    <View style={styles.field}>
      <Text style={styles.label}>{label}</Text>
      <View style={[styles.inputWrap, focused && styles.inputFocused, error ? styles.inputError : null]}>
        <TextInput
          {...input}
          accessibilityLabel={label}
          placeholderTextColor={colors.muted}
          onFocus={(e) => {
            setFocused(true);
            onFocus?.(e);
          }}
          onBlur={(e) => {
            setFocused(false);
            onBlur?.(e);
          }}
          style={[styles.input, style]}
        />
        {accessory}
      </View>
      {error ? <Text style={styles.error}>{error}</Text> : hint ? <Text style={styles.hint}>{hint}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  terms: { fontSize: typeScale.fine, lineHeight: 19, color: colors.muted, textAlign: 'center' },
  split: { flex: 1, flexDirection: 'row', backgroundColor: colors.background },
  pane: { flex: 1 },
  paneContent: { flexGrow: 1, justifyContent: 'center', alignItems: 'center', padding: 32 },
  back: { position: 'absolute', top: 24, left: 32, paddingVertical: 4 },
  backLabel: { color: colors.muted, fontSize: typeScale.body, fontWeight: '500' },
  card: { width: '100%', maxWidth: 400 },
  phoneContent: { flexGrow: 1, justifyContent: 'center', padding: 24 },
  form: { width: '100%', maxWidth: 400, alignSelf: 'center', gap: 16 },
  header: { gap: 6, marginBottom: 4 },
  title: { ...fonts.title, fontSize: typeScale.page, color: colors.text },
  subtitle: { fontSize: typeScale.body, lineHeight: 22, color: colors.muted },
  strong: { fontWeight: '600', color: colors.text },
  tabs: { flexDirection: 'row', backgroundColor: colors.tint, borderRadius: radius.small, padding: 4 },
  tab: { flex: 1, paddingVertical: 8, borderRadius: radius.small, alignItems: 'center' },
  tabActive: {
    backgroundColor: colors.surface,
    shadowColor: '#000',
    shadowOpacity: 0.08,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 1 },
  },
  tabLabel: { fontSize: typeScale.body, fontWeight: '600', color: colors.muted },
  tabLabelActive: { color: colors.text },
  field: { gap: 6 },
  label: { fontSize: typeScale.fine, fontWeight: '600', color: colors.text },
  hint: { fontSize: typeScale.fine, color: colors.muted },
  inputWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: radius.small,
    paddingHorizontal: 12,
    minHeight: 44,
  },
  inputFocused: { borderColor: colors.primary },
  inputError: { borderColor: colors.danger },
  error: { fontSize: typeScale.fine, color: colors.danger },
  input: {
    flex: 1,
    fontSize: typeScale.input,
    paddingVertical: 10,
    color: colors.text,
    ...(Platform.OS === 'web' ? ({ outlineStyle: 'none' } as object) : null),
  },
  accessory: { fontSize: typeScale.fine, fontWeight: '600', color: colors.primary, marginLeft: 8 },
  notice: {
    backgroundColor: colors.dangerTint,
    borderColor: colors.dangerBorder,
    borderWidth: 1,
    borderRadius: radius.small,
    padding: 12,
    gap: 8,
  },
  noticeText: { color: colors.danger, fontSize: typeScale.body, lineHeight: 20 },
  switch: { textAlign: 'center', fontSize: typeScale.body, color: colors.muted },
  switchLink: { color: colors.primary, fontWeight: '600' },
  forgot: { alignSelf: 'flex-end', minHeight: 44, justifyContent: 'center', paddingHorizontal: 8, marginTop: -16, marginRight: -8 },
  forgotText: { fontSize: typeScale.body, fontWeight: '600', color: colors.primary },
});
