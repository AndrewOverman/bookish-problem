import type Ionicons from '@expo/vector-icons/Ionicons';
import type { ComponentProps } from 'react';
import { Platform, useWindowDimensions } from 'react-native';

type IconName = ComponentProps<typeof Ionicons>['name'];

export type NavItem = {
  /** Route name inside src/app/(tabs). */
  name: 'index' | 'search' | 'scan' | 'wishlist' | 'friends' | 'clubs' | 'stats';
  title: string;
  /** A shorter label for the phone tab bar, where six tabs share the width. */
  shortTitle?: string;
  icon: IconName;
  activeIcon: IconName;
  /** Only offered on phone-sized layouts, where there's a camera to point at a book. */
  phoneOnly?: boolean;
  /**
   * Only listed in the web sidebar, to keep the phone bar from getting crowded;
   * phones open it from a button on the Library header instead.
   */
  wideOnly?: boolean;
};

export const NAV_ITEMS: NavItem[] = [
  { name: 'index', title: 'Library', icon: 'library-outline', activeIcon: 'library' },
  { name: 'search', title: 'Search', icon: 'search-outline', activeIcon: 'search' },
  { name: 'scan', title: 'Scan', icon: 'barcode-outline', activeIcon: 'barcode', phoneOnly: true },
  { name: 'wishlist', title: 'Wishlist', icon: 'heart-outline', activeIcon: 'heart' },
  { name: 'friends', title: 'Friends', icon: 'people-outline', activeIcon: 'people' },
  { name: 'clubs', title: 'Book clubs', shortTitle: 'Clubs', icon: 'chatbubbles-outline', activeIcon: 'chatbubbles' },
  { name: 'stats', title: 'Statistics', icon: 'stats-chart-outline', activeIcon: 'stats-chart', wideOnly: true },
];

/**
 * Screens that live beside the tabs without a tab of their own: Settings and Profile (and
 * Statistics on phones). Keeping them in the tab navigator keeps the web sidebar on screen.
 * Phones reach them from the Library header, so the Library tab stays lit while they're open.
 */
export const LIBRARY_EXTRAS = ['stats', 'settings', 'profile'] as const;

/** The phone tab to highlight for a screen: its own tab, or Library for the extras above. */
export function phoneTabFor(name: string | undefined): string | undefined {
  return (LIBRARY_EXTRAS as readonly string[]).includes(name ?? '') ? 'index' : name;
}

/** Widths of the full sidebar and the icon rail, for anything laid out beside them. */
export const SIDEBAR_WIDTH = 248;
export const RAIL_WIDTH = 76;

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
