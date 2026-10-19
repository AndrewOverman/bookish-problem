import Constants from 'expo-constants';
import { Platform } from 'react-native';

import { isSupabaseConfigured, supabase } from './supabase';

/**
 * Errors people hit, sent to the app_errors table for the admin dashboard's error log.
 * 'crash': a screen failed to draw. 'uncaught': nothing caught it. 'shown': the app showed it to them.
 */
export type ErrorKind = 'crash' | 'uncaught' | 'shown';

// Unit tests check what screens do, not what they report; errorLog's own tests turn it back on.
let enabled = process.env.NODE_ENV !== 'test';
export function setErrorReportingEnabled(on: boolean) {
  enabled = on;
}

let currentScreen: string | null = null;
/** The page people are on, so each report says where it happened. Kept up to date by the root layout. */
export function setErrorScreen(path: string) {
  currentScreen = path;
}

// The same error over and over (a retry loop, a re-render) is reported once.
const recent = new Map<string, number>();
const REPEAT_WINDOW_MS = 10_000;

/** The message to show for something thrown. */
export function errorText(e: unknown): string {
  if (e instanceof Error) return e.message;
  if (e && typeof e === 'object' && 'message' in e && typeof e.message === 'string') return e.message;
  return String(e);
}

const clip = (text: string | null | undefined, max: number) => (text ? text.slice(0, max) : null);

/**
 * Reports an error to the log. Never throws and never waits: a broken connection or a missing
 * table just means the report is lost, never that the app breaks further.
 */
export function reportError(e: unknown, kind: ErrorKind = 'shown', context?: Record<string, unknown>): void {
  if (!enabled || !isSupabaseConfigured) return;
  try {
    const message = clip(errorText(e).trim(), 1000) || 'Unknown error';
    const now = Date.now();
    const key = `${kind}:${message}:${currentScreen}`;
    if ((recent.get(key) ?? 0) > now - REPEAT_WINDOW_MS) return;
    recent.set(key, now);
    if (recent.size > 100) recent.clear();

    const row = {
      kind,
      message,
      stack: clip(e instanceof Error ? e.stack : null, 8000),
      screen: clip(currentScreen, 200),
      platform: Platform.OS === 'ios' || Platform.OS === 'android' ? Platform.OS : 'web',
      app_version: clip(Constants.expoConfig?.version ?? null, 40),
      context: context ?? null,
    };
    Promise.resolve(supabase.from('app_errors').insert(row)).catch(() => {});
  } catch {
    // Reporting must never be the thing that breaks.
  }
}

/** For catch blocks that show an error on screen: reports it, and returns the text to show. */
export function shownError(e: unknown, context?: Record<string, unknown>): string {
  reportError(e, 'shown', context);
  return errorText(e);
}

let installed = false;

/** Reports errors nothing else caught: React Native's global handler, or the browser's error events. */
export function installErrorHandlers() {
  if (installed) return;
  installed = true;
  if (Platform.OS === 'web') {
    if (typeof window === 'undefined' || !window.addEventListener) return;
    window.addEventListener('error', (event) => reportError(event.error ?? event.message, 'uncaught'));
    window.addEventListener('unhandledrejection', (event) => reportError(event.reason, 'uncaught'));
    return;
  }
  const errorUtils = (globalThis as { ErrorUtils?: ErrorUtilsLike }).ErrorUtils;
  if (!errorUtils) return;
  const previous = errorUtils.getGlobalHandler();
  errorUtils.setGlobalHandler((error, isFatal) => {
    reportError(error, isFatal ? 'crash' : 'uncaught');
    previous?.(error, isFatal);
  });
}

type ErrorUtilsLike = {
  getGlobalHandler(): ((error: unknown, isFatal?: boolean) => void) | undefined;
  setGlobalHandler(handler: (error: unknown, isFatal?: boolean) => void): void;
};
