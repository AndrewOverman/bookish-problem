import { useCallback, useEffect, useState } from 'react';

import { supabase } from './supabase';
import type { ShelfDisplay } from './types';

// Shared across screens so changing the setting updates every shelf at once.
let cached: { userId: string; display: ShelfDisplay } | null = null;
const listeners = new Set<() => void>();

function publish(userId: string, display: ShelfDisplay) {
  cached = { userId, display };
  listeners.forEach((l) => l());
}

async function fetchShelfDisplay(userId: string): Promise<ShelfDisplay> {
  const { data, error } = await supabase.from('profiles').select('shelf_display').eq('id', userId).maybeSingle();
  // Before migration 0002 runs the column doesn't exist; fall back to spines.
  if (error || !data) return 'spines';
  return data.shelf_display === 'covers' || data.shelf_display === 'list' ? data.shelf_display : 'spines';
}

/** The signed-in user's bookshelf style, saved on their profile. */
export function useShelfDisplay(userId: string | undefined) {
  const read = useCallback(
    (): ShelfDisplay => (userId && cached?.userId === userId ? cached.display : 'spines'),
    [userId],
  );
  const [display, setLocal] = useState<ShelfDisplay>(read);

  useEffect(() => {
    const listener = () => setLocal(read());
    listeners.add(listener);
    listener();
    if (userId && cached?.userId !== userId) {
      fetchShelfDisplay(userId).then((d) => publish(userId, d));
    }
    return () => {
      listeners.delete(listener);
    };
  }, [userId, read]);

  const setDisplay = useCallback(
    async (next: ShelfDisplay) => {
      if (!userId) return;
      const previous = read();
      publish(userId, next);
      const { error } = await supabase.from('profiles').update({ shelf_display: next }).eq('id', userId);
      if (error) {
        publish(userId, previous);
        throw error;
      }
    },
    [userId, read],
  );

  return { display, setDisplay };
}
