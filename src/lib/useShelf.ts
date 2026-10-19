import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';

import { getShelf } from './collection';
import type { Shelf, UserBook } from './types';
import { shownError } from './errorLog';

/** Loads a user's shelf and reloads it whenever the screen comes back into focus. */
export function useShelf(userId: string | undefined, shelf: Shelf) {
  const [items, setItems] = useState<UserBook[]>([]);
  // Starts as loading, so the empty message doesn't flash before the first load.
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!userId) return;
    setLoading(true);
    try {
      setItems(await getShelf(userId, shelf));
      setError(null);
    } catch (e) {
      setError(shownError(e));
    } finally {
      setLoading(false);
    }
  }, [userId, shelf]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  return { items, loading, error, reload: load };
}
