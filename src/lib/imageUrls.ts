import { supabaseUrl } from './supabase';

/** Open Library's cover service: the only place new covers come from (the database checks it too). */
const COVER_HOSTS = ['covers.openlibrary.org'];
/** Google Books covers on editions saved before Open Library became the only source. */
const OLDER_COVER_HOSTS = ['books.google.com', 'books.googleusercontent.com'];

function httpsHost(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && !url.username && !url.password && !url.port ? url.hostname : null;
  } catch {
    return null;
  }
}

/**
 * A cover link that may be saved to the shared catalogue or a club, or null. Anything else
 * could point at a server that logs everyone who looks at the book.
 */
export function catalogCoverUrl(value: unknown): string | null {
  const host = httpsHost(value);
  return host && COVER_HOSTS.includes(host) && (value as string).length <= 250 ? (value as string) : null;
}

/** A cover link that is safe to load, including older Google Books ones; undefined otherwise. */
export function displayCoverUrl(value: unknown): string | undefined {
  const host = httpsHost(value);
  return host && (COVER_HOSTS.includes(host) || OLDER_COVER_HOSTS.includes(host)) ? (value as string) : undefined;
}

/** A profile picture link, only when it is a file in this project's avatars bucket. */
export function displayAvatarUrl(value: unknown, projectUrl = supabaseUrl): string | undefined {
  if (typeof value !== 'string' || !projectUrl || !httpsHost(value)) return undefined;
  const prefix = `${projectUrl.replace(/\/+$/, '')}/storage/v1/object/public/avatars/`;
  return value.startsWith(prefix) && !value.slice(prefix.length).includes('..') ? value : undefined;
}
