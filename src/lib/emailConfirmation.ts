import * as Linking from 'expo-linking';
import { Platform } from 'react-native';

import { supabase } from './supabase';

/**
 * Where the confirmation email sends people back to: bookishproblem://auth/callback in builds,
 * exp://…/--/auth/callback in Expo Go, and <site>/auth/callback on the web.
 * Each form must be on the Supabase project's Redirect URLs allow list.
 */
export const confirmRedirectUrl = () => Linking.createURL('auth/callback');

export async function resendConfirmation(email: string): Promise<string | null> {
  const { error } = await supabase.auth.resend({
    type: 'signup',
    email: email.trim(),
    options: { emailRedirectTo: confirmRedirectUrl() },
  });
  if (!error) return null;
  if (error.code === 'over_email_send_rate_limit' || error.status === 429) {
    return 'Too many emails sent. Wait a minute, then try again.';
  }
  return error.message;
}

/** Reads params from both the query string and the #fragment, where Supabase puts tokens and errors. */
function urlParams(url: string): Record<string, string> {
  const params: Record<string, string> = {};
  const [beforeHash, hash = ''] = url.split('#');
  const query = beforeHash.split('?')[1] ?? '';
  for (const part of [query, hash]) {
    new URLSearchParams(part).forEach((value, key) => (params[key] = value));
  }
  return params;
}

export type ConfirmResult =
  | { ok: true; notice?: string }
  | { ok: false; expired: boolean; message: string };

/** Signs the user in from the link in a confirmation, email-change or password-reset email. */
export async function completeConfirmation(url: string | null): Promise<ConfirmResult> {
  const params = url ? urlParams(url) : {};
  if (params.error || params.error_description) {
    return {
      ok: false,
      expired: params.error_code === 'otp_expired',
      message: params.error_description?.replace(/\+/g, ' ') ?? 'This link didn’t work.',
    };
  }

  if (params.access_token && params.refresh_token) {
    const { error } = await supabase.auth.setSession({
      access_token: params.access_token,
      refresh_token: params.refresh_token,
    });
    if (error) return { ok: false, expired: false, message: error.message };
    return { ok: true };
  }

  if (params.code) {
    const { error } = await supabase.auth.exchangeCodeForSession(params.code);
    if (error) return { ok: false, expired: false, message: error.message };
    return { ok: true };
  }

  // The first link of a two-step email change only says to open the other one; nobody gets signed in.
  if (params.message) return { ok: true, notice: params.message.replace(/\+/g, ' ') };

  // On the web, Supabase reads the tokens from the URL itself before this screen runs.
  const { data } = await supabase.auth.getSession();
  if (data.session) return { ok: true };
  return {
    ok: false,
    expired: Platform.OS === 'web',
    message: 'We couldn’t confirm your email from this link.',
  };
}
