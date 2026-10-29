import Ionicons from '@expo/vector-icons/Ionicons';
import { router, usePathname } from 'expo-router';
import type { ComponentProps } from 'react';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { useIsAdmin } from '../../lib/admin';
import { useAuth } from '../../lib/auth';
import { useClubAlerts } from '../../lib/clubAlerts';
import { profileName, useMyProfile } from '../../lib/profile';
import { isSupabaseConfigured, supabase } from '../../lib/supabase';
import { Avatar } from '../Avatar';
import { colors, fonts, radius, typeScale } from '../theme';
import { NAV_ITEMS, RAIL_WIDTH, SIDEBAR_WIDTH } from './navItems';

type Props = { compact: boolean };

export { RAIL_WIDTH, SIDEBAR_WIDTH } from './navItems';

/** Where each sidebar entry lives. */
const HREFS: Record<string, string> = { index: '/' };
const hrefFor = (name: string) => HREFS[name] ?? `/${name}`;

/**
 * The sidebar entry a page belongs to, so it stays lit on pages opened from it: a friend's
 * library under Friends, a book's editions under Search, a club under Book clubs. A book page belongs to none.
 */
export function sidebarEntryFor(pathname: string): string | undefined {
  const first = pathname.split('/').filter(Boolean)[0];
  if (!first) return 'index';
  if (first === 'friend') return 'friends';
  if (first === 'work') return 'search';
  if (first === 'club') return 'clubs';
  if (['search', 'wishlist', 'friends', 'clubs', 'stats', 'settings', 'profile', 'admin'].includes(first)) return first;
  return undefined;
}

/**
 * Left sidebar for wide web screens, beside every page (not just the tabs), so it stays put when a
 * friend's library or a book opens. `compact` shrinks it to an icon rail on narrow desktops and tablets.
 * Scan isn't listed: there's no camera to hold up to a book here, and Search takes ISBNs.
 */
export function WebSidebar({ compact }: Props) {
  const focusedName = sidebarEntryFor(usePathname());
  const press = (name: string) => router.navigate(hrefFor(name) as never);
  const alerts = useClubAlerts(useAuth().session?.user.id, { poll: true }).length;

  return (
    <View style={[styles.panel, compact ? styles.panelCompact : styles.panelFull]} role="navigation">
      <Pressable onPress={() => press('index')} accessibilityLabel="Bookish Problem, go to Library" style={styles.brand}>
        <BrandMark />
        {!compact && <Text style={styles.brandText}>Bookish Problem</Text>}
      </Pressable>

      <View style={styles.items}>
        {NAV_ITEMS.filter((i) => !i.phoneOnly).map((item) => {
          const focused = focusedName === item.name;
          return (
            <SidebarButton
              key={item.name}
              icon={focused ? item.activeIcon : item.icon}
              label={item.title}
              compact={compact}
              focused={focused}
              badge={item.name === 'clubs' ? alerts : 0}
              onPress={() => press(item.name)}
            />
          );
        })}
      </View>

      <Account compact={compact} focusedName={focusedName} press={press} />
    </View>
  );
}

type ButtonProps = {
  icon: ComponentProps<typeof Ionicons>['name'];
  label: string;
  compact: boolean;
  focused?: boolean;
  /** A count of things waiting, e.g. book club invitations. */
  badge?: number;
  onPress: () => void;
};

function SidebarButton({ icon, label, compact, focused = false, badge = 0, onPress }: ButtonProps) {
  const [hovered, setHovered] = useState(false);
  return (
    <Pressable
      onPress={onPress}
      onHoverIn={() => setHovered(true)}
      onHoverOut={() => setHovered(false)}
      accessibilityRole="link"
      accessibilityState={{ selected: focused }}
      accessibilityLabel={badge ? `${label}, ${badge} new` : label}
      style={[
        styles.item,
        compact && styles.itemCompact,
        hovered && styles.itemHover,
        focused && styles.itemActive,
      ]}
    >
      {focused && <View style={styles.accent} />}
      <Ionicons name={icon} size={20} color={focused ? colors.brass : colors.paper} style={!focused && styles.dim} />
      {!compact && <Text style={[styles.itemText, focused && styles.itemTextActive]}>{label}</Text>}
      {badge ? (
        <View style={[styles.badge, compact && styles.badgeCompact]} testID="nav-badge">
          <Text style={styles.badgeText}>{badge > 9 ? '9+' : badge}</Text>
        </View>
      ) : null}
    </Pressable>
  );
}

type AccountProps = { compact: boolean; focusedName: string | undefined; press: (name: string) => void };

function Account({ compact, focusedName, press }: AccountProps) {
  const { session } = useAuth();
  const profile = useMyProfile(session?.user.id);
  const admin = useIsAdmin(session?.user.id);
  const [hovered, setHovered] = useState(false);
  if (!isSupabaseConfigured) return null;

  if (!session) {
    return (
      <View style={styles.footer}>
        <SidebarButton icon="log-in-outline" label="Sign in" compact={compact} onPress={() => router.push('/sign-in')} />
      </View>
    );
  }

  const email = session.user.email ?? 'Signed in';
  return (
    <View style={styles.footer}>
      <Pressable
        onPress={() => press('profile')}
        onHoverIn={() => setHovered(true)}
        onHoverOut={() => setHovered(false)}
        accessibilityRole="link"
        accessibilityLabel={`Profile, ${email}`}
        accessibilityState={{ selected: focusedName === 'profile' }}
        style={[styles.who, compact && styles.whoCompact, hovered && styles.itemHover, focusedName === 'profile' && styles.itemActive]}
      >
        <Avatar url={profile?.avatar_url} name={profile ? profileName(profile) : email} />
        {!compact && (
          // The name friends see, with the sign-in email under it.
          <View style={styles.whoText}>
            {profile ? (
              <Text style={styles.name} numberOfLines={1}>
                {profileName(profile)}
              </Text>
            ) : null}
            <Text style={styles.email} numberOfLines={1}>
              {email}
            </Text>
          </View>
        )}
      </Pressable>
      {admin ? (
        <SidebarButton
          icon={focusedName === 'admin' ? 'shield-checkmark' : 'shield-checkmark-outline'}
          label="Admin"
          compact={compact}
          focused={focusedName === 'admin'}
          onPress={() => press('admin')}
        />
      ) : null}
      <SidebarButton
        icon={focusedName === 'settings' ? 'settings' : 'settings-outline'}
        label="Settings"
        compact={compact}
        focused={focusedName === 'settings'}
        onPress={() => press('settings')}
      />
      <SidebarButton
        icon="log-out-outline"
        label="Sign out"
        compact={compact}
        onPress={() => void supabase.auth.signOut()}
      />
    </View>
  );
}

/** Three little spines on a plank, echoing the sign-in artwork. */
function BrandMark() {
  return (
    <View style={styles.mark} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <View style={styles.markSpines}>
        <View style={[styles.spine, { height: 22, backgroundColor: colors.brass }]} />
        <View style={[styles.spine, { height: 26, backgroundColor: '#A4513B' }]} />
        <View style={[styles.spine, { height: 19, backgroundColor: '#C5CDBF', transform: [{ rotate: '-8deg' }] }]} />
      </View>
      <View style={styles.plank} />
    </View>
  );
}

const styles = StyleSheet.create({
  panel: {
    backgroundColor: colors.ink,
    paddingVertical: 20,
    gap: 28,
    borderRightWidth: 1,
    borderRightColor: 'rgba(0, 0, 0, 0.2)',
  },
  panelFull: { width: SIDEBAR_WIDTH, paddingHorizontal: 14 },
  panelCompact: { width: RAIL_WIDTH, paddingHorizontal: 12, alignItems: 'center' },
  brand: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 6, minHeight: 36 },
  brandText: { ...fonts.brand, fontSize: typeScale.item, color: colors.paper },
  mark: { width: 32, alignItems: 'center' },
  markSpines: { flexDirection: 'row', alignItems: 'flex-end', gap: 2 },
  spine: { width: 8, borderRadius: 1.5 },
  plank: { width: 32, height: 3, borderRadius: 1, backgroundColor: colors.brass, marginTop: 1 },
  items: { gap: 4, flex: 1, alignSelf: 'stretch' },
  item: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    height: 44,
    paddingHorizontal: 14,
    borderRadius: radius.small,
  },
  itemCompact: { justifyContent: 'center', paddingHorizontal: 0 },
  itemHover: { backgroundColor: 'rgba(244, 236, 224, 0.07)' },
  itemActive: { backgroundColor: 'rgba(244, 236, 224, 0.12)' },
  accent: {
    position: 'absolute',
    left: 0,
    top: 10,
    bottom: 10,
    width: 3,
    borderRadius: 2,
    backgroundColor: colors.brass,
  },
  dim: { opacity: 0.75 },
  badge: {
    marginLeft: 'auto',
    minWidth: 20,
    height: 20,
    borderRadius: radius.round,
    paddingHorizontal: 6,
    backgroundColor: colors.brass,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeCompact: { position: 'absolute', top: 4, right: 8, minWidth: 16, height: 16, paddingHorizontal: 4 },
  badgeText: { color: colors.ink, fontSize: typeScale.tiny, fontWeight: '800' },
  itemText: { fontSize: typeScale.body, fontWeight: '500', color: colors.paper, opacity: 0.8 },
  itemTextActive: { opacity: 1, fontWeight: '700' },
  footer: {
    alignSelf: 'stretch',
    gap: 6,
    paddingTop: 16,
    borderTopWidth: 1,
    borderTopColor: 'rgba(244, 236, 224, 0.12)',
  },
  who: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 8, paddingVertical: 6, borderRadius: radius.small },
  whoCompact: { justifyContent: 'center', paddingHorizontal: 0 },
  whoText: { flex: 1, minWidth: 0 },
  name: { color: colors.paper, fontSize: typeScale.body, fontWeight: '600' },
  email: { color: colors.paper, opacity: 0.7, fontSize: typeScale.fine },
});
