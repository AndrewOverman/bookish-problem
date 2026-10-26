import * as Linking from 'expo-linking';
import { Platform } from 'react-native';

import { supabase } from './supabase';

/**
 * Where the confirmation email sends people back to: bookishproblem://auth/callback in builds,
 * exp://…/--/auth/callback in Expo Go, and <site>/auth/callback on the web.
 * Each form must be on the Supabase project's Redirect URLs allow list.
 */
export const confirmRedirectUrl = () => Linking.createURL('auth/callback');

export async function resendConfirmation(email: string, captchaToken?: string): Promise<string | null> {
  const { error } = await supabase.auth.resend({
    type: 'signup',
    email: email.trim(),
    options: { emailRedirectTo: confirmRedirectUrl(), captchaToken },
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
  | {
      ok: false;
      expired: boolean;
      /**
       * The link itself was good (so a sign-up email is now confirmed), but it can only sign
       * someone in on the device that asked for the email.
       */
      otherDevice: boolean;
      message: string;
    };

const LINK_FAILED = 'This link didn’t work.';

// One exchange per code, even if the screen asks twice (codes only work once).
const exchanges = new Map<string, Promise<ConfirmResult>>();

async function exchange(code: string): Promise<ConfirmResult> {
  const { error } = await supabase.auth.exchangeCodeForSession(code);
  if (!error) return { ok: true };
  if (error.code === 'pkce_code_verifier_not_found') {
    return { ok: false, expired: false, otherDevice: true, message: 'Open this link on the device where you asked for the email.' };
  }
  return { ok: false, expired: false, otherDevice: false, message: 'This link has already been used, or it has expired.' };
}

/**
 * Signs the user in from the link in a confirmation, email-change or password-reset email.
 * Only a one-time code is accepted, and only on the device that asked for the email. Links
 * carrying a ready-made session (anyone can build one for their own account) are refused,
 * and nothing from the link is shown as text, so a crafted link can't put words on screen.
 */
export async function completeConfirmation(url: string | null): Promise<ConfirmResult> {
  const params = url ? urlParams(url) : {};
  if (params.error || params.error_description || params.error_code) {
    return { ok: false, expired: params.error_code === 'otp_expired', otherDevice: false, message: LINK_FAILED };
  }

  if (params.code) {
    let pending = exchanges.get(params.code);
    if (!pending) {
      pending = exchange(params.code);
      exchanges.set(params.code, pending);
    }
    return pending;
  }

  // An older-style link with the session in it. A real one has already confirmed the email.
  if (params.access_token || params.refresh_token) {
    return { ok: false, expired: false, otherDevice: true, message: LINK_FAILED };
  }

  // The first link of a two-step email change only says to open the other one; nobody gets signed in.
  if (params.message) return { ok: true, notice: 'Now open the link we sent to your other email address to finish the change.' };

  return { ok: false, expired: Platform.OS === 'web', otherDevice: false, message: 'We couldn’t confirm your email from this link.' };
}
