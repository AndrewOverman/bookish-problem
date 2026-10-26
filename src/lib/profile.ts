import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import * as Linking from 'expo-linking';
import { useCallback, useEffect, useState } from 'react';

import { supabase } from './supabase';
import type { Profile } from './types';

// Shared across screens so a new picture or name shows in the sidebar and Settings at once.
let cached: Profile | null = null;
const listeners = new Set<() => void>();

function publish(profile: Profile | null) {
  cached = profile;
  listeners.forEach((l) => l());
}

/** For tests: forget the cached profile. */
export function resetProfileCache() {
  cached = null;
}

async function fetchProfile(userId: string): Promise<Profile | null> {
  const { data, error } = await supabase
    .from('profiles')
    .select('id, username, display_name, avatar_url')
    .eq('id', userId)
    .maybeSingle();
  if (error || !data) return null;
  return data as Profile;
}

/** The signed-in user's own profile: username, name and picture. */
export function useMyProfile(userId: string | undefined) {
  const read = useCallback(() => (userId && cached?.id === userId ? cached : null), [userId]);
  const [profile, setLocal] = useState<Profile | null>(read);

  useEffect(() => {
    const listener = () => setLocal(read());
    listeners.add(listener);
    listener();
    if (userId && cached?.id !== userId) {
      fetchProfile(userId).then((p) => p && publish(p));
    }
    return () => {
      listeners.delete(listener);
    };
  }, [userId, read]);

  return profile;
}

/** The name friends see: the display name if set, otherwise @username. */
export const profileName = (p: Pick<Profile, 'username' | 'display_name'>) => p.display_name?.trim() || `@${p.username}`;

export const USERNAME_PATTERN = /^[a-z0-9_]{3,24}$/;
export const DISPLAY_NAME_MAX = 50;

/** Why a username can't be used, or null when it's fine. Matches the database check. */
export function usernameProblem(username: string): string | null {
  if (username.length < 3) return 'Usernames need at least 3 characters.';
  if (username.length > 24) return 'Usernames can be at most 24 characters.';
  if (!USERNAME_PATTERN.test(username)) return 'Use only lowercase letters, numbers and underscores.';
  return null;
}

/** Saves a new username and display name. Throws a readable message when the username is taken. */
export async function saveNames(profile: Profile, username: string, displayName: string): Promise<Profile> {
  const next = { username: username.trim().toLowerCase(), display_name: displayName.trim() || null };
  const { error } = await supabase.from('profiles').update(next).eq('id', profile.id);
  if (error) {
    if (error.code === '23505') throw new Error('That username is taken. Try another one.');
    throw new Error(error.message);
  }
  const saved = { ...profile, ...next };
  publish(saved);
  return saved;
}

const AVATARS = 'avatars';

/** The file inside the avatars bucket that a public picture URL points to, if it's one of ours. */
function avatarPath(url: string | null): string | null {
  const marker = `/storage/v1/object/public/${AVATARS}/`;
  const at = url?.indexOf(marker) ?? -1;
  return url && at >= 0 ? decodeURIComponent(url.slice(at + marker.length)) : null;
}

function base64ToBytes(base64: string): Uint8Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

/**
 * Shrinks a picked image to a 512px JPEG, uploads it to avatars/<user id>/ and points the
 * profile at it. Each upload gets a new file name so old copies don't linger in caches,
 * and the previous picture is deleted afterwards.
 */
export async function uploadAvatar(profile: Profile, imageUri: string): Promise<Profile> {
  const rendered = await ImageManipulator.manipulate(imageUri).resize({ width: 512 }).renderAsync();
  const image = await rendered.saveAsync({ format: SaveFormat.JPEG, compress: 0.8, base64: true });
  if (!image.base64) throw new Error('Couldn’t read that picture.');

  const path = `${profile.id}/avatar-${Date.now()}.jpg`;
  const upload = await supabase.storage
    .from(AVATARS)
    .upload(path, base64ToBytes(image.base64), { contentType: 'image/jpeg', upsert: true });
  if (upload.error) throw new Error(upload.error.message);

  const { publicUrl } = supabase.storage.from(AVATARS).getPublicUrl(path).data;
  const { error } = await supabase.from('profiles').update({ avatar_url: publicUrl }).eq('id', profile.id);
  if (error) {
    await supabase.storage.from(AVATARS).remove([path]);
    throw new Error(error.message);
  }

  const previous = avatarPath(profile.avatar_url);
  if (previous) await supabase.storage.from(AVATARS).remove([previous]);
  const saved = { ...profile, avatar_url: publicUrl };
  publish(saved);
  return saved;
}

export async function removeAvatar(profile: Profile): Promise<Profile> {
  const { error } = await supabase.from('profiles').update({ avatar_url: null }).eq('id', profile.id);
  if (error) throw new Error(error.message);
  const previous = avatarPath(profile.avatar_url);
  if (previous) await supabase.storage.from(AVATARS).remove([previous]);
  const saved = { ...profile, avatar_url: null };
  publish(saved);
  return saved;
}

/**
 * Where email-change and password-reset links send people back to: the same auth/callback
 * screen as sign-up confirmation, with ?flow= saying which one it is. Each form of the URL
 * must be on the Supabase project's Redirect URLs allow list (bookishproblem://**, etc.).
 */
export const authRedirectUrl = (flow: 'email-change' | 'recovery') =>
  Linking.createURL('auth/callback', { queryParams: { flow } });

function readable(error: { code?: string; status?: number; message: string }): string {
  if (error.code === 'over_email_send_rate_limit' || error.status === 429) {
    return 'Too many emails sent. Wait a minute, then try again.';
  }
  if (error.code === 'email_exists') return 'Another account already uses that email.';
  if (error.code === 'same_password') return 'Your new password must be different from your current one.';
  if (error.code === 'weak_password') return error.message || 'Pick a stronger password.';
  return error.message;
}

/** Starts an email change. Supabase emails a link that confirms it (to both addresses with secure email change). */
export async function changeEmail(newEmail: string): Promise<void> {
  const { error } = await supabase.auth.updateUser(
    { email: newEmail.trim() },
    { emailRedirectTo: authRedirectUrl('email-change') },
  );
  if (error) throw new Error(readable(error));
}

/**
 * Changes the password of the signed-in user. Checks the current password first by signing
 * in with it, so someone using an unlocked device can't lock the owner out.
 */
export async function changePassword(
  email: string,
  currentPassword: string,
  newPassword: string,
  captchaToken?: string,
): Promise<void> {
  const check = await supabase.auth.signInWithPassword({ email, password: currentPassword, options: { captchaToken } });
  if (check.error) {
    throw new Error(check.error.code === 'invalid_credentials' ? 'Your current password isn’t right.' : readable(check.error));
  }
  await setNewPassword(newPassword);
}

/** Sets a new password for whoever is signed in, e.g. after opening a reset link. */
export async function setNewPassword(newPassword: string): Promise<void> {
  const { error } = await supabase.auth.updateUser({ password: newPassword });
  if (error) throw new Error(readable(error));
}

/** Emails a link that opens the app's "set a new password" screen. */
export async function sendPasswordReset(email: string, captchaToken?: string): Promise<void> {
  const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), {
    redirectTo: authRedirectUrl('recovery'),
    captchaToken,
  });
  if (error) throw new Error(readable(error));
}

export const PASSWORD_MIN = 8;
