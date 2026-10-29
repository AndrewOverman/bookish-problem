import { reportError } from './errorLog';

/**
 * Turns a failure into a sentence people can act on. Database and network errors carry technical
 * wording ("new row violates row-level security policy", "TypeError: Failed to fetch"), so those are
 * mapped to plain messages and the detail is logged instead. Messages the app writes itself, such as
 * "That username is taken", have no database code and pass through as they are.
 * Every error passed here is shown to someone, so it also goes to the error log.
 */
export function friendlyError(e: unknown, fallback = 'Something went wrong. Please try again.'): string {
  // The admin dashboard's error log gets the original error, not the plain sentence.
  reportError(e, 'shown');
  const err = (e ?? {}) as { message?: unknown; code?: unknown; status?: unknown; name?: unknown };
  const message = typeof err.message === 'string' ? err.message : typeof e === 'string' ? e : '';
  const code = typeof err.code === 'string' ? err.code : '';
  const status = typeof err.status === 'number' ? err.status : 0;

  if (isOffline(message, err.name)) return 'You seem to be offline. Check your connection and try again.';
  if (code === 'PGRST301' || code === 'PGRST303' || /jwt expired|not authenticated|invalid jwt/i.test(message) || status === 401) {
    return 'You’ve been signed out. Sign in again to continue.';
  }
  if (code === '42501' || /row-level security|permission denied/i.test(message)) {
    return 'You’re not allowed to do that.';
  }
  if (code === '23505') return 'That’s already there.';
  // A table or function the app expects is missing: a database update hasn't been applied yet.
  if (code === '42P01' || code === '42883' || code === '42703' || code === 'PGRST202' || code === 'PGRST204' || code === 'PGRST205') {
    warn(e);
    return 'This isn’t available yet. Please try again later.';
  }
  // Any other database code is technical detail, not a sentence.
  if (code) {
    warn(e);
    return fallback;
  }
  return message || fallback;
}

function isOffline(message: string, name: unknown): boolean {
  return /failed to fetch|network request failed|networkerror|load failed|fetch failed/i.test(message) || name === 'AuthRetryableFetchError';
}

function warn(e: unknown) {
  // Kept for whoever is debugging; people see the plain sentence.
  if (process.env.NODE_ENV !== 'test') console.warn(e);
}
