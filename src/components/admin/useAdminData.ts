import { useFocusEffect } from 'expo-router';
import { useCallback, useRef, useState } from 'react';

import { friendlyError } from '../../lib/errors';

/**
 * Loads a dashboard page's data on every visit, with a reload for pull-to-refresh and after changes.
 * `load` should keep its identity between renders (a module function, or useCallback); a new one loads again.
 */
export function useAdminData<T>(load: () => Promise<T>) {
  const [data, setData] = useState<T | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  // Only the newest load may set the data, so a slow earlier one can't overwrite it.
  const latest = useRef(0);

  const reload = useCallback(async () => {
    const id = ++latest.current;
    setLoading(true);
    try {
      const result = await load();
      if (id !== latest.current) return;
      setData(result);
      setError(null);
    } catch (e) {
      if (id === latest.current) setError(friendlyError(e));
    } finally {
      if (id === latest.current) setLoading(false);
    }
  }, [load]);

  useFocusEffect(
    useCallback(() => {
      reload();
    }, [reload]),
  );

  return { data, loading, error, reload };
}
