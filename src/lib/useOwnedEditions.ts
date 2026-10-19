import { useCallback, useEffect, useState } from 'react';

import { getOwnedEditions, type OwnedEditions } from './collection';
import type { Shelf } from './types';

const NONE: OwnedEditions = { works: new Map(), isbns: new Map() };

/** The user's works and editions, for "In your library" marks. Marks are a nicety, so failures show none. */
export function useOwnedEditions(userId: string | undefined) {
  const [owned, setOwned] = useState<OwnedEditions>(NONE);
  const reload = useCallback(() => {
    Promise.resolve()
      .then(() => (userId ? getOwnedEditions(userId) : NONE))
      .then(setOwned, () => setOwned(NONE));
  }, [userId]);

  useEffect(() => {
    reload();
  }, [reload]);

  return { owned, reload };
}

/** The mark shown on a book you already have. */
export function ownedLabel(shelf: Shelf | undefined): string | null {
  return shelf === 'library' ? 'In your library' : shelf === 'wishlist' ? 'On your wishlist' : null;
}
