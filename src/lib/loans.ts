import { supabase } from './supabase';

/** Who has one of the collector's copies, and since when. Only the owner can read it. */
export type Loan = {
  user_book_id: string;
  borrower: string;
  /** YYYY-MM-DD */
  lent_on: string;
};

export const MAX_BORROWER_LENGTH = 60;

/** The current loan on a copy, or null when it's on the shelf (or isn't yours). */
export async function getLoan(userBookId: string): Promise<Loan | null> {
  const { data, error } = await supabase
    .from('book_loans')
    .select('user_book_id, borrower, lent_on')
    .eq('user_book_id', userBookId)
    .maybeSingle();
  if (error) throw error;
  return (data as Loan | null) ?? null;
}

/** Lends a copy out, or changes who has it and since when if it's already out. */
export async function lendBook(
  userBookId: string,
  changes: { borrower: string; lent_on: string },
  alreadyLent: boolean,
): Promise<void> {
  const borrower = changes.borrower.trim();
  const { error } = alreadyLent
    ? await supabase.from('book_loans').update({ borrower, lent_on: changes.lent_on }).eq('user_book_id', userBookId)
    : await supabase.from('book_loans').insert({ user_book_id: userBookId, borrower, lent_on: changes.lent_on });
  if (error) throw error;
}

/** The book is back: the loan is cleared. */
export async function returnBook(userBookId: string): Promise<void> {
  const { error } = await supabase.from('book_loans').delete().eq('user_book_id', userBookId);
  if (error) throw error;
}

/** A loan that has come back. */
export type PastLoan = {
  id: string;
  borrower: string;
  /** YYYY-MM-DD */
  lent_on: string;
  /** YYYY-MM-DD */
  returned_on: string;
};

/** Who has borrowed a copy before, most recent first. Only the owner can read it. */
export async function getLoanHistory(userBookId: string): Promise<PastLoan[]> {
  const { data, error } = await supabase
    .from('book_loan_history')
    .select('id, borrower, lent_on, returned_on')
    .eq('user_book_id', userBookId)
    .order('returned_on', { ascending: false })
    .order('created_at', { ascending: false });
  if (error) throw error;
  return (data ?? []) as PastLoan[];
}
