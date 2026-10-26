import { router, usePathname, useRootNavigationState } from 'expo-router';
import { useEffect } from 'react';

import { isPublicPath, useSignInRequired } from '../lib/signInGate';

/**
 * Sends signed-out visitors who are online to the sign-in page instead of the app, remembering the
 * page they asked for (a friend invite, say) so signing in takes them there.
 */
export function SignInGate() {
  const required = useSignInRequired();
  const pathname = usePathname();
  // Navigating before the root navigator has mounted throws on phones.
  const ready = !!useRootNavigationState()?.key;
  const redirect = ready && required && !isPublicPath(pathname);

  useEffect(() => {
    if (!redirect) return;
    router.replace({ pathname: '/sign-in', params: pathname === '/' ? {} : { next: pathname } });
  }, [redirect, pathname]);

  return null;
}
