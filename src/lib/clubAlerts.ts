import { useEffect, useState } from 'react';
import { AppState } from 'react-native';

import { getClubAlerts, type ClubAlert } from './clubs';

/**
 * Book club alerts shared by the menus (a count on Book clubs) and the Book clubs page
 * (the list). In-app only: they show while the app is open, not as phone notifications.
 */
let current: ClubAlert[] = [];
let forUser: string | undefined;
const listeners = new Set<() => void>();
const REFRESH_MS = 5 * 60_000;

function publish(alerts: ClubAlert[]) {
  current = alerts;
  listeners.forEach((l) => l());
}

/** Fetches the alerts again, e.g. after joining a club or voting. Errors leave the old ones. */
export async function refreshClubAlerts(userId = forUser): Promise<void> {
  if (!userId) return;
  forUser = userId;
  try {
    const alerts = await getClubAlerts(userId);
    if (forUser === userId) publish(alerts);
  } catch {
    // No connection, or the clubs migration hasn't run yet: no alerts.
  }
}

/** For tests: forget everything. */
export function resetClubAlerts() {
  current = [];
  forUser = undefined;
}

/** The signed-in user's alerts. With `poll`, also refreshes on open, on return to the app and every few minutes. */
export function useClubAlerts(userId: string | undefined, { poll = false } = {}): ClubAlert[] {
  const [alerts, setAlerts] = useState<ClubAlert[]>(() => (userId && forUser === userId ? current : []));

  useEffect(() => {
    const listener = () => setAlerts(userId && forUser === userId ? current : []);
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  }, [userId]);

  useEffect(() => {
    if (!poll || !userId) return;
    if (forUser !== userId) {
      forUser = userId;
      publish([]);
    }
    refreshClubAlerts(userId);
    const timer = setInterval(() => refreshClubAlerts(userId), REFRESH_MS);
    const sub = AppState.addEventListener('change', (state) => state === 'active' && refreshClubAlerts(userId));
    return () => {
      clearInterval(timer);
      sub.remove();
    };
  }, [poll, userId]);

  return alerts;
}
