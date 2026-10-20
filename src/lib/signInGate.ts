import { useNetworkState } from 'expo-network';

import { useAuth } from './auth';
import { isSupabaseConfigured } from './supabase';

/** Pages anyone can open signed out: signing in itself, email links, and the terms it links to. */
const PUBLIC_PATHS = ['/sign-in', '/auth/', '/legal/'];

export function isPublicPath(pathname: string) {
  return PUBLIC_PATHS.some((p) => pathname === p || pathname.startsWith(p.endsWith('/') ? p : `${p}/`));
}

/**
 * Where to go after signing in, from the sign-in page's `next` parameter. Only paths inside the
 * app, so a crafted link can't send someone to another site.
 */
export function safeNext(next: unknown): string | null {
  if (typeof next !== 'string' || !next.startsWith('/') || next.startsWith('//') || next.includes('\\')) return null;
  if (isPublicPath(next)) return null;
  return next;
}

/**
 * True when a signed-out visitor is online and so should sign in before seeing the app. Offline,
 * signing in can't work, so the app stays as it is with its "Sign in to see…" prompts. Until the
 * saved session and the connection are known this stays false, so signed-in users never see a flash.
 */
export function useSignInRequired() {
  const { session, loading } = useAuth();
  const network = useNetworkState();
  const online = network.isConnected === true && network.isInternetReachable !== false;
  return isSupabaseConfigured && !loading && !session && online;
}
