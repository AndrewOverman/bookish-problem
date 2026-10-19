import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';

import { isSpineTheme, type SpineTheme } from '../components/bookshelf/bookLook';
import { useAuth } from './auth';
import { usePlan } from './plus';
import { supabase } from './supabase';

type SpineThemeState = {
  /** The colours shelves are drawn in: the saved choice with Plus, Classic otherwise. */
  theme: SpineTheme;
  /** What the person picked, even if Plus has run out. */
  saved: SpineTheme;
  setTheme: (theme: SpineTheme) => Promise<void>;
};

const SpineThemeContext = createContext<SpineThemeState>({
  theme: 'classic',
  saved: 'classic',
  setTheme: async () => {},
});

/** Loads the signed-in person's spine colours (Plus) for every shelf in the app. */
export function SpineThemeProvider({ children }: { children: ReactNode }) {
  const { session } = useAuth();
  const userId = session?.user.id;
  const { plan } = usePlan(userId);
  // Keyed by person, so signing in as someone else never shows the last one's colors.
  const [choice, setChoice] = useState<{ userId: string; theme: SpineTheme } | null>(null);
  const saved: SpineTheme = choice && choice.userId === userId ? choice.theme : 'classic';

  useEffect(() => {
    if (!userId) return;
    let live = true;
    supabase
      .from('profiles')
      .select('spine_theme')
      .eq('id', userId)
      .maybeSingle()
      .then(({ data, error }) => {
        // Before migration 0012 the column doesn't exist; stay on Classic.
        if (live && !error && isSpineTheme(data?.spine_theme)) setChoice({ userId, theme: data.spine_theme });
      });
    return () => {
      live = false;
    };
  }, [userId]);

  const setTheme = useCallback(
    async (next: SpineTheme) => {
      if (!userId) return;
      const previous = saved;
      setChoice({ userId, theme: next });
      const { error } = await supabase.from('profiles').update({ spine_theme: next }).eq('id', userId);
      if (error) {
        setChoice({ userId, theme: previous });
        throw new Error(error.message);
      }
    },
    [userId, saved],
  );

  const value = useMemo(
    () => ({ theme: plan.plus ? saved : 'classic', saved, setTheme }) as SpineThemeState,
    [plan.plus, saved, setTheme],
  );
  return <SpineThemeContext.Provider value={value}>{children}</SpineThemeContext.Provider>;
}

export const useSpineTheme = () => useContext(SpineThemeContext);
