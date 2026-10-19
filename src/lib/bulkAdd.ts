import { useCallback, useEffect, useRef, useState } from 'react';

import { lookupIsbn, normalizeIsbn } from './bookApi';
import { addToShelf, getUserBookByIsbn } from './collection';
import { friendlyError } from './errors';
import type { Edition, Shelf } from './types';

/** How long the scan box waits after a complete ISBN-13 before taking it, for scanners that don't press Enter. */
export const SCAN_SETTLE_MS = 300;
/** Lookups run a few at a time, so scanning a whole stack doesn't flood the book APIs. */
const LOOKUP_CONCURRENCY = 3;

/**
 * Pulls the ISBNs out of what a scanner or a person typed. Several can arrive at once (a paste,
 * or a scanner that doesn't press Enter between books), separated by spaces, commas or new lines.
 * Book barcodes can carry a 2 or 5 digit price add-on after the ISBN, which is dropped.
 */
export function parseScan(text: string): { isbns: string[]; invalid: string[] } {
  const isbns: string[] = [];
  const invalid: string[] = [];
  for (const token of text.split(/[\s,;]+/).filter(Boolean)) {
    const digits = token.replace(/[^0-9Xx]/g, '');
    const addOn = /^(97[89]\d{10})(\d{2}|\d{5})$/.exec(digits);
    const isbn = normalizeIsbn(addOn ? addOn[1] : token);
    if (isbn) isbns.push(isbn);
    else invalid.push(token);
  }
  return { isbns, invalid };
}

/** True when the scan box holds a whole ISBN-13 (with or without an add-on), so it can be taken without Enter. */
export function isCompleteScan(text: string): boolean {
  const digits = text.replace(/[^0-9]/g, '');
  return /^97[89]\d{10}(\d{2}|\d{5})?$/.test(digits) && !/[^0-9\s-]/.test(text);
}

export type BulkState = 'looking' | 'ready' | 'owned' | 'notFound' | 'failed' | 'adding' | 'added';

export type BulkItem = {
  /** The ISBN-13 that was scanned, which also identifies the row. */
  isbn: string;
  state: BulkState;
  edition?: Edition;
  /** Where the collector already keeps this book, when they do. */
  ownedShelf?: Shelf;
  /** Whether a failure happened looking the book up or adding it, so Retry knows which to redo. */
  failedAt?: 'lookup' | 'add';
  error?: string;
};

export type ScanResult =
  | { kind: 'queued'; isbns: string[]; duplicates: string[]; invalid: string[] }
  | { kind: 'empty' };

/**
 * A running list of scanned books for adding many at once. Each scan is looked up straight away;
 * nothing is saved until addAll.
 */
export function useBulkAdd(userId: string | undefined) {
  // Newest first, so the book just scanned is at the top.
  const [items, setItems] = useState<BulkItem[]>([]);
  const [adding, setAdding] = useState(false);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  // The list as of the latest change, so callbacks fired in quick succession (a fast scanner) see each other's work.
  const itemsRef = useRef(items);
  const commit = useCallback((next: BulkItem[]) => {
    itemsRef.current = next;
    if (mounted.current) setItems(next);
  }, []);

  const patch = useCallback((isbn: string, changes: Partial<BulkItem>) => {
    commit(itemsRef.current.map((item) => (item.isbn === isbn ? { ...item, ...changes } : item)));
  }, [commit]);

  // Lookups start in scan order, but only a few run at a time.
  const [pool] = useState(() => createPool(LOOKUP_CONCURRENCY));
  const queueLookup = useCallback((isbn: string) => pool.run(isbn, () => lookUp(isbn, userId, patch)), [pool, userId, patch]);

  const scan = useCallback(
    (text: string): ScanResult => {
      const { isbns, invalid } = parseScan(text);
      if (!isbns.length && !invalid.length) return { kind: 'empty' };
      const seen = new Set(itemsRef.current.map((i) => i.isbn));
      const fresh: string[] = [];
      const duplicates: string[] = [];
      for (const isbn of isbns) {
        if (seen.has(isbn)) duplicates.push(isbn);
        else {
          seen.add(isbn);
          fresh.push(isbn);
        }
      }
      if (fresh.length) {
        const added = fresh.map((isbn): BulkItem => ({ isbn, state: 'looking' }));
        commit([...added.reverse(), ...itemsRef.current]);
        fresh.forEach(queueLookup);
      }
      return { kind: 'queued', isbns: fresh, duplicates, invalid };
    },
    [commit, queueLookup],
  );

  const remove = useCallback(
    (isbn: string) => {
      pool.drop(isbn);
      commit(itemsRef.current.filter((i) => i.isbn !== isbn));
    },
    [pool, commit],
  );

  const retry = useCallback(
    (isbn: string) => {
      const item = itemsRef.current.find((i) => i.isbn === isbn);
      if (!item || item.state !== 'failed') return;
      if (item.failedAt === 'add') {
        patch(isbn, { state: 'ready', failedAt: undefined, error: undefined });
      } else {
        patch(isbn, { state: 'looking', failedAt: undefined, error: undefined });
        queueLookup(isbn);
      }
    },
    [patch, queueLookup],
  );

  /** Adds every looked-up book that isn't already in the collection, one after another. */
  const addAll = useCallback(
    async (shelf: Shelf): Promise<{ added: number; failed: number }> => {
      if (!userId) return { added: 0, failed: 0 };
      const ready = itemsRef.current.filter((i) => i.state === 'ready' && i.edition);
      // Oldest first, so the books land in the order they were scanned.
      ready.reverse();
      setAdding(true);
      let added = 0;
      let failed = 0;
      for (const item of ready) {
        patch(item.isbn, { state: 'adding' });
        try {
          await addToShelf(userId, item.edition!, shelf);
          patch(item.isbn, { state: 'added', ownedShelf: shelf });
          added += 1;
        } catch (e) {
          patch(item.isbn, { state: 'failed', failedAt: 'add', error: errorText(e) });
          failed += 1;
        }
      }
      if (mounted.current) setAdding(false);
      return { added, failed };
    },
    [userId, patch],
  );

  const clearAdded = useCallback(() => commit(itemsRef.current.filter((i) => i.state !== 'added')), [commit]);

  return { items, adding, scan, remove, retry, addAll, clearAdded };
}

async function lookUp(isbn: string, userId: string | undefined, patch: (isbn: string, changes: Partial<BulkItem>) => void) {
  try {
    const edition = await lookupIsbn(isbn);
    if (!edition) {
      patch(isbn, { state: 'notFound' });
      return;
    }
    if (!edition.isbn13) edition.isbn13 = isbn;
    const owned = userId ? await getUserBookByIsbn(userId, edition.isbn13) : null;
    patch(isbn, owned ? { state: 'owned', edition, ownedShelf: owned.shelf } : { state: 'ready', edition });
  } catch (e) {
    patch(isbn, { state: 'failed', failedAt: 'lookup', error: errorText(e) });
  }
}

/** Runs keyed async tasks at most `size` at a time, in the order queued. Waiting tasks can be dropped. */
export function createPool(size: number) {
  let active = 0;
  let waiting: { key: string; task: () => Promise<unknown> }[] = [];
  const next = () => {
    while (active < size && waiting.length) {
      const { task } = waiting.shift()!;
      active += 1;
      task()
        .catch(() => {})
        .finally(() => {
          active -= 1;
          next();
        });
    }
  };
  return {
    run(key: string, task: () => Promise<unknown>) {
      waiting.push({ key, task });
      next();
    },
    drop(key: string) {
      waiting = waiting.filter((w) => w.key !== key);
    },
  };
}

const errorText = (e: unknown) => friendlyError(e);

/** Counts by state, for the summary line and the Add button. */
export function countStates(items: BulkItem[]): Record<BulkState, number> {
  const counts: Record<BulkState, number> = { looking: 0, ready: 0, owned: 0, notFound: 0, failed: 0, adding: 0, added: 0 };
  for (const item of items) counts[item.state] += 1;
  return counts;
}
