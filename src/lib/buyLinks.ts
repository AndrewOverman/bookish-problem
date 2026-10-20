import AsyncStorage from '@react-native-async-storage/async-storage';
import { useCallback, useEffect, useState } from 'react';

import { isbn10From13 } from './bookApi';
import type { Edition } from './types';

export type BuyStore = 'bookshop' | 'amazon';
export type BuyChoice = BuyStore | 'off';

/** Affiliate ids, set in .env. A store without one is never offered. */
const IDS: Record<BuyStore, string | undefined> = {
  bookshop: process.env.EXPO_PUBLIC_BOOKSHOP_AFFILIATE_ID,
  amazon: process.env.EXPO_PUBLIC_AMAZON_ASSOCIATE_TAG,
};

export const STORE_NAMES: Record<BuyStore, string> = { bookshop: 'Bookshop.org', amazon: 'Amazon' };

/** Stores with an affiliate id, Bookshop.org first. */
export function availableStores(ids = IDS): BuyStore[] {
  return (['bookshop', 'amazon'] as BuyStore[]).filter((s) => !!ids[s]?.trim());
}

/**
 * The affiliate link to buy this edition, or null when the store can't sell it by ISBN.
 * Bookshop.org takes the ISBN-13; Amazon's product id for a print book is its ISBN-10.
 */
export function buyUrl(edition: Pick<Edition, 'isbn13' | 'isbn10'>, store: BuyStore, ids = IDS): string | null {
  const id = ids[store]?.trim();
  if (!id || !edition.isbn13 || !/^97[89]\d{10}$/.test(edition.isbn13)) return null;
  if (store === 'bookshop') return `https://bookshop.org/a/${encodeURIComponent(id)}/${edition.isbn13}`;
  // Checked again here: an ISBN-10 saved before the database checked it could carry its own ?tag=.
  const isbn10 = edition.isbn10 && /^\d{9}[\dX]$/.test(edition.isbn10) ? edition.isbn10 : null;
  const asin = isbn10 ?? isbn10From13(edition.isbn13);
  return asin ? `https://www.amazon.com/dp/${asin}?tag=${encodeURIComponent(id)}` : null;
}

const KEY = 'bookish-problem:buy-store';

// Shared so changing it in Settings updates any open book at once.
let current: BuyChoice | null = null;
const listeners = new Set<() => void>();

function defaultChoice(): BuyChoice {
  return availableStores()[0] ?? 'off';
}

/** Which store the Buy button goes to on this device (Bookshop.org unless changed), or 'off'. */
export function useBuyStore() {
  const [choice, setLocal] = useState<BuyChoice>(() => current ?? defaultChoice());

  useEffect(() => {
    const listener = () => setLocal(current ?? defaultChoice());
    listeners.add(listener);
    if (current === null) {
      AsyncStorage.getItem(KEY)
        .then((saved) => {
          const stores = availableStores();
          current = saved === 'off' || stores.includes(saved as BuyStore) ? (saved as BuyChoice) : defaultChoice();
          listeners.forEach((l) => l());
        })
        .catch(() => {});
    }
    return () => {
      listeners.delete(listener);
    };
  }, []);

  const setChoice = useCallback((next: BuyChoice) => {
    current = next;
    listeners.forEach((l) => l());
    AsyncStorage.setItem(KEY, next).catch(() => {});
  }, []);

  return { choice, setChoice, stores: availableStores() };
}

/** For tests: forget the saved choice. */
export function resetBuyStore() {
  current = null;
}
