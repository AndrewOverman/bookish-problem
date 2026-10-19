import * as Linking from 'expo-linking';
import { Platform, Share } from 'react-native';

/**
 * A link that opens a friend request to this user: the web address in a browser, the
 * bookishproblem:// link in the app (or the Expo Go address while developing).
 */
export function inviteUrl(userId: string): string {
  return Linking.createURL(`/invite/${userId}`);
}

/**
 * Shares the invite link with the phone's share sheet, or the browser's where it has one.
 * Browsers without one get the link copied instead. Says which happened, or null if cancelled.
 */
export async function shareInvite(userId: string, name: string): Promise<'shared' | 'copied' | null> {
  const url = inviteUrl(userId);
  const message = `${name} wants to be friends on Bookish Problem, to see each other's books: ${url}`;
  const nav = typeof navigator === 'undefined' ? undefined : navigator;
  if (Platform.OS === 'web' && !nav?.share) {
    await nav?.clipboard?.writeText(url);
    return 'copied';
  }
  const result = await Share.share({ message });
  return result.action === Share.dismissedAction ? null : 'shared';
}
