import 'react-native-url-polyfill/auto';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { createClient } from '@supabase/supabase-js';
import { Platform } from 'react-native';

const url = process.env.EXPO_PUBLIC_SUPABASE_URL ?? '';

/** The project's address, for recognising its own storage links. Empty until .env has it. */
export const supabaseUrl = url;
const anonKey = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY ?? '';

/** False until .env has Supabase credentials; search and scanning still work without them. */
export const isSupabaseConfigured = Boolean(url && anonKey);

export const supabase = createClient(
  url || 'https://placeholder.supabase.co',
  anonKey || 'placeholder-anon-key',
  {
    auth: {
      storage: Platform.OS === 'web' ? undefined : AsyncStorage,
      autoRefreshToken: true,
      persistSession: true,
      // Email links carry a one-time code that only the device that asked for the email can
      // use (it keeps the matching secret). Links carrying ready-made sessions are refused,
      // so nobody can sign someone into the wrong account with a crafted link.
      flowType: 'pkce',
      // The auth/callback screen trades the code itself, on every platform.
      detectSessionInUrl: false,
    },
  },
);
