import { toEdition } from './edition';
import { supabase } from './supabase';
import type { Book, Edition, ReadingStatus, Shelf, UserBook } from './types';

/** Finds the edition in the shared catalogue, inserting it the first time anyone adds it. */
async function upsertBook(input: Edition): Promise<Book> {
  const edition = toEdition(input);
  if (!edition) throw new Error('This book is missing its title.');
  if (edition.isbn13) {
    const { data: existing } = await supabase.from('books').select('*').eq('isbn13', edition.isbn13).maybeSingle();
    if (existing) return existing as Book;
  }
  const { data, error } = await supabase.from('books').insert(edition).select().single();
  if (error) throw error;
  return data as Book;
}

export async function addToShelf(userId: string, edition: Edition, shelf: Shelf): Promise<void> {
  const book = await upsertBook(edition);
  const { error } = await supabase
    .from('user_books')
    .upsert({ user_id: userId, book_id: book.id, shelf }, { onConflict: 'user_id,book_id' });
  if (error) throw error;
}

export async function getShelf(userId: string, shelf: Shelf): Promise<UserBook[]> {
  const { data, error } = await supabase
    .from('user_books')
    .select('*, books(*)')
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
    .select('*, books!inner(*)')
    .eq('user_id', userId)
    .eq('books.isbn13', isbn13)
    .maybeSingle();
  return (data as UserBook | null) ?? null;
}

export async function updateUserBook(
  id: string,
  changes: Partial<Pick<UserBook, 'shelf' | 'reading_status' | 'rating' | 'notes' | 'started_at' | 'finished_at' | 'tags'>>,
): Promise<void> {
  const { error } = await supabase.from('user_books').update(changes).eq('id', id);
  if (error) throw error;
}

/** Sets the status and fills in start/finish dates the first time they apply. */
export async function setReadingStatus(item: UserBook, status: ReadingStatus): Promise<void> {
  const today = new Date().toISOString().slice(0, 10);
  await updateUserBook(item.id, {
    reading_status: status,
    started_at: status === 'reading' && !item.started_at ? today : item.started_at,
    finished_at: status === 'read' && !item.finished_at ? today : item.finished_at,
  });
}

export async function removeUserBook(id: string): Promise<void> {
  const { error } = await supabase.from('user_books').delete().eq('id', id);
  if (error) throw error;
}

/** One copy on someone's shelf. Friends can read it too (Row Level Security). */
export async function getUserBook(id: string): Promise<UserBook | null> {
  const { data, error } = await supabase.from('user_books').select('*, books(*)').eq('id', id).maybeSingle();
  if (error) throw error;
  return (data as UserBook | null) ?? null;
}

/** Every tag list on the collector's own copies, for suggesting tags they already use. */
export async function getMyTags(userId: string): Promise<string[][]> {
  const { data, error } = await supabase.from('user_books').select('tags').eq('user_id', userId);
  if (error) throw error;
  return ((data ?? []) as { tags: string[] | null }[]).map((r) => r.tags ?? []);
}
