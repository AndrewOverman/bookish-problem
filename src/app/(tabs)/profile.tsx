import * as ImagePicker from 'expo-image-picker';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ActivityIndicator, Platform, ScrollView, StyleSheet, Text, TextInput, View, type TextInputProps } from 'react-native';

import { Avatar } from '../../components/Avatar';
import { Button } from '../../components/Button';
import { Captcha } from '../../components/Captcha';
import { PageHeader, useIsWide, usePageStyle } from '../../components/layout';
import { SupporterBadge } from '../../components/PlusUpsell';
import { SignInPrompt } from '../../components/SignInPrompt';
import { colors, radius, typeScale, ui } from '../../components/theme';
import { useAuth } from '../../lib/auth';
import type { CaptchaHandle } from '../../lib/captcha';
import { friendlyError } from '../../lib/errors';
import { useSupporterBadge } from '../../lib/plus';
import {
  changeEmail,
  changePassword,
  DISPLAY_NAME_MAX,
  PASSWORD_MIN,
  profileName,
  removeAvatar,
  saveNames,
  sendPasswordReset,
  uploadAvatar,
  useMyProfile,
  usernameProblem,
} from '../../lib/profile';

type Status = { text: string; error: boolean } | null;

const errorText = (e: unknown) => friendlyError(e);

/** Opened from the name and email at the bottom of the web sidebar, or the top of Settings on phones. */
export default function ProfileScreen() {
  const { session } = useAuth();
  const profile = useMyProfile(session?.user.id);
  const wide = useIsWide();
  const page = usePageStyle('narrow');

  if (!session) return <SignInPrompt what="your profile" title="Profile" />;
  if (!profile) {
    return (
      <View style={[ui.screen, styles.loading]}>
        <ActivityIndicator color={colors.primary} />
      </View>
    );
  }

  const email = session.user.email ?? '';
  return (
    <ScrollView
      style={ui.screen}
      contentContainerStyle={wide ? [ui.content, page, styles.wideContent] : ui.content}
      keyboardShouldPersistTaps="handled"
    >
      <PageHeader title="Profile" />
      <PictureSection key={`picture-${profile.id}`} />
      <NamesSection key={`names-${profile.id}`} />
      <EmailSection email={email} pendingEmail={session.user.new_email} />
      <PasswordSection email={email} />
    </ScrollView>
  );
}

function useProfile() {
  const { session } = useAuth();
  // Only rendered once the profile has loaded.
  return useMyProfile(session?.user.id)!;
}

function PictureSection() {
  const profile = useProfile();
  const badge = useSupporterBadge(profile.id);
  const [busy, setBusy] = useState<'upload' | 'remove' | null>(null);
  const [status, setStatus] = useState<Status>(null);

  async function pick() {
    setStatus(null);
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: 'images',
      allowsEditing: true,
      aspect: [1, 1],
      quality: 1,
    });
    const uri = result.canceled ? null : result.assets?.[0]?.uri;
    if (!uri) return;
    setBusy('upload');
    try {
      await uploadAvatar(profile, uri);
      setStatus({ text: 'Picture updated.', error: false });
    } catch (e) {
      setStatus({ text: `Couldn’t save your picture: ${errorText(e)}`, error: true });
    } finally {
      setBusy(null);
    }
  }

  async function remove() {
    setStatus(null);
    setBusy('remove');
    try {
      await removeAvatar(profile);
      setStatus({ text: 'Picture removed.', error: false });
    } catch (e) {
      setStatus({ text: `Couldn’t remove your picture: ${errorText(e)}`, error: true });
    } finally {
      setBusy(null);
    }
  }

  return (
    <Section title="Picture" detail="Friends see it next to your name.">
      <View style={styles.pictureRow}>
        <View style={styles.avatarColumn}>
          <Avatar url={profile.avatar_url} name={profileName(profile)} size={88} />
          <SupporterBadge badge={badge} />
        </View>
        <View style={styles.pictureButtons}>
          <Button
            title={profile.avatar_url ? 'Change picture' : 'Add a picture'}
            onPress={pick}
            loading={busy === 'upload'}
            disabled={busy !== null}
          />
          {profile.avatar_url ? (
            <Button
              title="Remove picture"
              variant="danger"
              onPress={remove}
              loading={busy === 'remove'}
              disabled={busy !== null}
            />
          ) : null}
        </View>
      </View>
      <StatusText status={status} />
    </Section>
  );
}

function NamesSection() {
  const profile = useProfile();
  const [displayName, setDisplayName] = useState(profile.display_name ?? '');
  const [username, setUsername] = useState(profile.username);
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState<Status>(null);

  const cleanUsername = username.trim().toLowerCase();
  const problem = usernameProblem(cleanUsername);
  const changed = cleanUsername !== profile.username || displayName.trim() !== (profile.display_name ?? '');

  async function save() {
    setStatus(null);
    setSaving(true);
    try {
      const saved = await saveNames(profile, cleanUsername, displayName);
      setUsername(saved.username);
      setDisplayName(saved.display_name ?? '');
      setStatus({ text: 'Saved.', error: false });
    } catch (e) {
      setStatus({ text: errorText(e), error: true });
    } finally {
      setSaving(false);
    }
  }

  return (
    <Section title="Name and username">
      <Field
        label="Name"
        hint="Shown to friends instead of your username. Optional."
        placeholder="e.g. Andrew"
        value={displayName}
        onChangeText={setDisplayName}
        maxLength={DISPLAY_NAME_MAX}
        autoComplete="name"
      />
      <Field
        label="Username"
        hint={cleanUsername && problem ? undefined : 'Friends find you by this. Lowercase letters, numbers and underscores.'}
        error={cleanUsername !== profile.username ? problem : null}
        value={username}
        onChangeText={setUsername}
        autoCapitalize="none"
        autoCorrect={false}
        autoComplete="username"
        maxLength={24}
        prefix="@"
      />
      <Button title="Save" onPress={save} loading={saving} disabled={!changed || problem !== null} />
      <StatusText status={status} />
    </Section>
  );
}

function EmailSection({ email, pendingEmail }: { email: string; pendingEmail?: string }) {
  const [newEmail, setNewEmail] = useState('');
  const [sending, setSending] = useState(false);
  const [status, setStatus] = useState<Status>(null);
  const clean = newEmail.trim();
  const valid = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean) && clean.toLowerCase() !== email.toLowerCase();

  async function submit() {
    setStatus(null);
    setSending(true);
    try {
      await changeEmail(clean);
      setNewEmail('');
      setStatus({
        text: `Check ${clean} for a link to confirm the change. You may also need to confirm it from ${email}. Until then, keep signing in with ${email}.`,
        error: false,
      });
    } catch (e) {
      setStatus({ text: errorText(e), error: true });
    } finally {
      setSending(false);
    }
  }

  return (
    <Section title="Email">
      <Text style={ui.body}>
        You sign in with <Text style={styles.strong}>{email}</Text>.
      </Text>
      {pendingEmail && !status ? (
        <Text style={ui.subtitle}>Waiting for you to confirm {pendingEmail} from the email we sent.</Text>
      ) : null}
      <Field
        label="New email"
        placeholder="you@example.com"
        value={newEmail}
        onChangeText={setNewEmail}
        autoCapitalize="none"
        autoCorrect={false}
        autoComplete="email"
        keyboardType="email-address"
        onSubmitEditing={valid ? submit : undefined}
      />
      <Button title="Change email" onPress={submit} loading={sending} disabled={!valid} />
      <StatusText status={status} />
    </Section>
  );
}

function PasswordSection({ email }: { email: string }) {
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [confirm, setConfirm] = useState('');
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState<Status>(null);
  const [resetStatus, setResetStatus] = useState<Status>(null);
  const [resetting, setResetting] = useState(false);
  const [cooldown, setCooldown] = useState(0);
  const captcha = useRef<CaptchaHandle>(null);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = setTimeout(() => setCooldown((s) => s - 1), 1000);
    return () => clearTimeout(timer);
  }, [cooldown]);

  const tooShort = next.length > 0 && next.length < PASSWORD_MIN;
  const mismatch = confirm.length > 0 && confirm !== next;
  const ready = current.length > 0 && next.length >= PASSWORD_MIN && confirm === next;

  async function submit() {
    setStatus(null);
    setSaving(true);
    try {
      await changePassword(email, current, next, await captcha.current?.getToken());
      setCurrent('');
      setNext('');
      setConfirm('');
      setStatus({ text: 'Password changed.', error: false });
    } catch (e) {
      setStatus({ text: errorText(e), error: true });
    } finally {
      setSaving(false);
    }
  }

  async function reset() {
    setResetStatus(null);
    setResetting(true);
    try {
      await sendPasswordReset(email, await captcha.current?.getToken());
      setResetStatus({ text: `Sent a reset link to ${email}. Open it on this device to pick a new password.`, error: false });
      setCooldown(60);
    } catch (e) {
      setResetStatus({ text: errorText(e), error: true });
    } finally {
      setResetting(false);
    }
  }

  return (
    <Section title="Password">
      <Captcha ref={captcha} />
      <Field
        label="Current password"
        value={current}
        onChangeText={setCurrent}
        secureTextEntry
        autoComplete="current-password"
      />
      <Field
        label="New password"
        hint={`At least ${PASSWORD_MIN} characters.`}
        error={tooShort ? `Use at least ${PASSWORD_MIN} characters.` : null}
        value={next}
        onChangeText={setNext}
        secureTextEntry
        autoComplete="new-password"
      />
      <Field
        label="Confirm new password"
        error={mismatch ? 'The passwords don’t match.' : null}
        value={confirm}
        onChangeText={setConfirm}
        secureTextEntry
        autoComplete="new-password"
        onSubmitEditing={ready ? submit : undefined}
      />
      <Button title="Change password" onPress={submit} loading={saving} disabled={!ready} />
      <StatusText status={status} />

      <View style={styles.divider} />
      <Text style={ui.subtitle}>Forgot your current password? We can email you a link to set a new one.</Text>
      <Button
        title={cooldown > 0 ? `Send reset email (${cooldown}s)` : 'Send reset email'}
        variant="secondary"
        onPress={reset}
        loading={resetting}
        disabled={cooldown > 0}
      />
      <StatusText status={resetStatus} />
    </Section>
  );
}

function Section({ title, detail, children }: { title: string; detail?: string; children: ReactNode }) {
  return (
    <View style={styles.section}>
      <Text style={styles.heading} accessibilityRole="header">
        {title}
      </Text>
      {detail ? <Text style={ui.subtitle}>{detail}</Text> : null}
      <View style={[ui.card, styles.card]}>{children}</View>
    </View>
  );
}

type FieldProps = TextInputProps & { label: string; hint?: string; error?: string | null; prefix?: string };

function Field({ label, hint, error, prefix, style, ...input }: FieldProps) {
  const [focused, setFocused] = useState(false);
  return (
    <View style={styles.field}>
      <Text style={styles.label}>{label}</Text>
      <View style={[styles.inputWrap, focused && styles.inputFocused, error ? styles.inputError : null]}>
        {prefix ? <Text style={styles.prefix}>{prefix}</Text> : null}
        <TextInput
          {...input}
          accessibilityLabel={label}
          placeholderTextColor={colors.muted}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          style={[styles.input, style]}
        />
      </View>
      {error ? <Text style={styles.error}>{error}</Text> : hint ? <Text style={styles.hint}>{hint}</Text> : null}
    </View>
  );
}

function StatusText({ status }: { status: Status }) {
  if (!status) return null;
  return (
    <Text style={[styles.status, status.error && styles.error]} accessibilityLiveRegion="polite">
      {status.text}
    </Text>
  );
}

const styles = StyleSheet.create({
  loading: { alignItems: 'center', justifyContent: 'center' },
  wideContent: { paddingTop: 0, paddingBottom: 48 },
  section: { gap: 8, marginBottom: 12 },
  heading: { fontSize: typeScale.body, fontWeight: '600', color: colors.text },
  card: { gap: 14, padding: 16 },
  pictureRow: { flexDirection: 'row', alignItems: 'center', gap: 20 },
  avatarColumn: { alignItems: 'center', gap: 8 },
  pictureButtons: { flex: 1, gap: 8 },
  strong: { fontWeight: '700' },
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
  prefix: { fontSize: typeScale.body, color: colors.muted, marginRight: 2 },
  input: {
    flex: 1,
    fontSize: typeScale.input,
    paddingVertical: 10,
    color: colors.text,
    ...(Platform.OS === 'web' ? ({ outlineStyle: 'none' } as object) : null),
  },
  error: { fontSize: typeScale.fine, color: colors.danger },
  status: { fontSize: typeScale.body, color: colors.muted },
  divider: { height: 1, backgroundColor: colors.border, marginVertical: 4 },
});
