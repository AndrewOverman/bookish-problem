import { toEdition } from './edition';
import { supabase } from './supabase';
import type { Book, CustomStatus, Edition, ReadingStatus, Shelf, UserBook } from './types';

/** A copy with its edition and, when it has one, its custom status. */
const COPY = '*, books(*), custom_status:custom_statuses(id, label)';

/**
 * The user's own row for this edition, inserting it the first time they shelve it. Each person
 * has their own rows, so nobody's version of an ISBN can stand in for anybody else's.
 */
async function upsertBook(userId: string, input: Edition): Promise<Book> {
  const edition = toEdition(input);
  if (!edition) throw new Error('This book is missing its title.');
  if (edition.isbn13) {
    const mine = await getMyCatalogBook(userId, edition.isbn13);
    if (mine) return mine;
    // A copy saved before rows had owners (or taken from a friend's shelf) is reused, not doubled.
    const copy = await getUserBookByIsbn(userId, edition.isbn13).catch(() => null);
    if (copy) return copy.books;
  }
  const { data, error } = await supabase.from('books').insert(edition).select().single();
  if (error) throw error;
  return data as Book;
}

/**
 * An edition this user added before (including one typed in by hand), so it opens without
 * asking Open Library. Null when there isn't one.
 */
export async function getMyCatalogBook(userId: string, isbn13: string): Promise<Book | null> {
  const { data, error } = await supabase.from('books').select('*').eq('isbn13', isbn13).eq('added_by', userId).maybeSingle();
  return error ? null : ((data as Book | null) ?? null);
}

/**
 * Anyone's edition of this ISBN, such as a friend's book typed in by hand. Only for showing a
 * book Open Library doesn't know; it is never reused for anyone else's shelf.
 */
export async function getCatalogBook(isbn13: string): Promise<Book | null> {
  const { data, error } = await supabase
    .from('books')
    .select('*')
    .eq('isbn13', isbn13)
    .order('created_at', { ascending: true })
    .limit(1)
    .maybeSingle();
  return error ? null : ((data as Book | null) ?? null);
}

export async function addToShelf(userId: string, edition: Edition, shelf: Shelf): Promise<void> {
  const book = await upsertBook(userId, edition);
  const { error } = await supabase
    .from('user_books')
    .upsert({ user_id: userId, book_id: book.id, shelf }, { onConflict: 'user_id,book_id' });
  if (error) throw error;
}

/** Puts a book already in the catalogue, such as one from a friend's shelf, on the user's own shelf. */
export async function addBookToShelf(userId: string, bookId: string, shelf: Shelf): Promise<void> {
  const { error } = await supabase
    .from('user_books')
    .upsert({ user_id: userId, book_id: bookId, shelf }, { onConflict: 'user_id,book_id' });
  if (error) throw error;
}

/** The user's own copy of this exact edition, if they have one. */
export async function getMyCopyOfBook(userId: string, bookId: string): Promise<UserBook | null> {
  const { data, error } = await supabase.from('user_books').select(COPY).eq('user_id', userId).eq('book_id', bookId).maybeSingle();
  if (error) throw error;
  return (data as UserBook | null) ?? null;
}

export async function getShelf(userId: string, shelf: Shelf): Promise<UserBook[]> {
  const { data, error } = await supabase
    .from('user_books')
    .select(COPY)
    .eq('user_id', userId)
    .eq('shelf', shelf)
    .order('updated_at', { ascending: false });
  if (error) throw error;
  return (data ?? []) as UserBook[];
}

/** Every book the user has finished, on any shelf, for the Statistics screen. */
export async function getReadBooks(userId: string): Promise<UserBook[]> {
  const { data, error } = await supabase
    .from('user_books')
    .select('*, books(*)')
    .eq('user_id', userId)
    .eq('reading_status', 'read')
    .order('finished_at', { ascending: false });
  if (error) throw error;
  return (data ?? []) as UserBook[];
}

export async function getUserBookByIsbn(userId: string, isbn13: string): Promise<UserBook | null> {
  const { data } = await supabase
    .from('user_books')
    .select('*, books!inner(*), custom_status:custom_statuses(id, label)')
    .eq('user_id', userId)
    .eq('books.isbn13', isbn13)
    .maybeSingle();
  return (data as UserBook | null) ?? null;
}

export async function updateUserBook(
  id: string,
  changes: Partial<Pick<UserBook, 'shelf' | 'reading_status' | 'custom_status_id' | 'rating' | 'notes' | 'started_at' | 'finished_at' | 'tags'>>,
): Promise<void> {
  const { error } = await supabase.from('user_books').update(changes).eq('id', id);
  if (error) throw error;
}

/** Sets the status and fills in start/finish dates the first time they apply. */
export async function setReadingStatus(item: UserBook, status: ReadingStatus): Promise<void> {
  const today = new Date().toISOString().slice(0, 10);
  await updateUserBook(item.id, {
    reading_status: status,
    custom_status_id: null,
    started_at: status === 'reading' && !item.started_at ? today : item.started_at,
    finished_at: status === 'read' && !item.finished_at ? today : item.finished_at,
  });
}

/** Puts a copy on one of the collector's own statuses. */
export async function setCustomStatus(item: UserBook, statusId: string): Promise<void> {
  await updateUserBook(item.id, { custom_status_id: statusId });
}

/** A collector's own statuses, oldest first. Friends can read them too. */
export async function getCustomStatuses(userId: string): Promise<CustomStatus[]> {
  const { data, error } = await supabase
    .from('custom_statuses')
    .select('id, user_id, label')
    .eq('user_id', userId)
    .order('created_at');
  if (error) throw error;
  return (data ?? []) as CustomStatus[];
}

export async function createCustomStatus(label: string): Promise<CustomStatus> {
  const { data, error } = await supabase.from('custom_statuses').insert({ label }).select('id, user_id, label').single();
  if (error) throw error;
  return data as CustomStatus;
}

/** Deletes a status. Its books go back to their built-in status. */
export async function deleteCustomStatus(id: string): Promise<void> {
  const { error } = await supabase.from('custom_statuses').delete().eq('id', id);
  if (error) throw error;
}

export async function removeUserBook(id: string): Promise<void> {
  const { error } = await supabase.from('user_books').delete().eq('id', id);
  if (error) throw error;
}

/** One copy on someone's shelf. Friends can read it too (Row Level Security). */
export async function getUserBook(id: string): Promise<UserBook | null> {
  const { data, error } = await supabase.from('user_books').select(COPY).eq('id', id).maybeSingle();
  if (error) throw error;
  return (data as UserBook | null) ?? null;
}

/** The collector's copies of any edition of these works, on either shelf, for a series list. */
export async function getCopiesOfWorks(userId: string, workKeys: string[]): Promise<UserBook[]> {
  if (workKeys.length === 0) return [];
  const { data, error } = await supabase
    .from('user_books')
    .select('*, books!inner(*), custom_status:custom_statuses(id, label)')
    .eq('user_id', userId)
    .in('books.work_key', workKeys);
  if (error) throw error;
  return (data ?? []) as UserBook[];
}

/** Every tag list on the collector's own copies, for suggesting tags they already use. */
export async function getMyTags(userId: string): Promise<string[][]> {
  const { data, error } = await supabase.from('user_books').select('tags').eq('user_id', userId);
  if (error) throw error;
  return ((data ?? []) as { tags: string[] | null }[]).map((r) => r.tags ?? []);
}

export type OwnedEditions = { works: Map<string, Shelf>; isbns: Map<string, Shelf> };

/**
 * Which works and editions the user already has, and on which shelf, so Search and the editions
 * page can mark them. Library wins when a work is on both shelves.
 */
export async function getOwnedEditions(userId: string): Promise<OwnedEditions> {
  const { data, error } = await supabase
    .from('user_books')
    .select('shelf, books!inner(work_key, isbn13)')
    .eq('user_id', userId);
  if (error) throw error;
  const works = new Map<string, Shelf>();
  const isbns = new Map<string, Shelf>();
  const keep = (map: Map<string, Shelf>, key: string | null, shelf: Shelf) => {
    if (key && map.get(key) !== 'library') map.set(key, shelf);
  };
  for (const row of (data ?? []) as unknown as { shelf: Shelf; books: { work_key: string | null; isbn13: string | null } }[]) {
    keep(works, row.books.work_key, row.shelf);
    keep(isbns, row.books.isbn13, row.shelf);
  }
  return { works, isbns };
}

