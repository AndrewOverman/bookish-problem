import type Ionicons from '@expo/vector-icons/Ionicons';
import type { ComponentProps } from 'react';
import { Platform, useWindowDimensions } from 'react-native';

type IconName = ComponentProps<typeof Ionicons>['name'];

export type NavItem = {
  /** Route name inside src/app/(tabs). */
  name: 'index' | 'search' | 'scan' | 'wishlist' | 'friends';
  title: string;
  icon: IconName;
  activeIcon: IconName;
  /** Only offered on phone-sized layouts, where there's a camera to point at a book. */
  phoneOnly?: boolean;
};

export const NAV_ITEMS: NavItem[] = [
  { name: 'index', title: 'Library', icon: 'library-outline', activeIcon: 'library' },
  { name: 'search', title: 'Search', icon: 'search-outline', activeIcon: 'search' },
  { name: 'scan', title: 'Scan', icon: 'barcode-outline', activeIcon: 'barcode', phoneOnly: true },
  { name: 'wishlist', title: 'Wishlist', icon: 'heart-outline', activeIcon: 'heart' },
  { name: 'friends', title: 'Friends', icon: 'people-outline', activeIcon: 'people' },
];

/** Width at which the web app swaps the bottom bar for a sidebar. */
export const WIDE_MIN = 768;
/** Below this, the sidebar collapses to an icon rail. */
export const FULL_SIDEBAR_MIN = 1100;

/**
 * 'phone' for the iOS/Android apps and phone-width browsers, otherwise the web sidebar layouts.
 * Native tablets keep the phone layout so scanning stays available there.
 */
export function useNavLayout(): 'phone' | 'rail' | 'sidebar' {
  const { width } = useWindowDimensions();
  if (Platform.OS !== 'web' || width < WIDE_MIN) return 'phone';
  return width < FULL_SIDEBAR_MIN ? 'rail' : 'sidebar';
}
