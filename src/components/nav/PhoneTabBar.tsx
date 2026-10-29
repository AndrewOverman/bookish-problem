import Ionicons from '@expo/vector-icons/Ionicons';
import type { BottomTabBarProps } from 'expo-router/js-tabs';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';

import { useAuth } from '../../lib/auth';
import { useClubAlerts } from '../../lib/clubAlerts';
import { colors, radius, typeScale } from '../theme';
import { NAV_ITEMS, phoneTabFor, type NavItem } from './navItems';
import { useTabPress } from './useTabPress';

const SCAN_SIZE = 58;

/**
 * Bottom bar for phones: the tabs with a raised Scan button among them,
 * since scanning a barcode is the quickest way to add a book.
 */
export function PhoneTabBar({ state, navigation, insets }: BottomTabBarProps) {
  const { focusedName: screen, press } = useTabPress({ state, navigation });
  const focusedName = phoneTabFor(screen);
  const alerts = useClubAlerts(useAuth().session?.user.id, { poll: true }).length;

  return (
    <View style={[styles.bar, { paddingBottom: Math.max(insets.bottom, 8) }]} accessibilityRole="tablist">
      {NAV_ITEMS.filter((i) => !i.wideOnly).map((item) =>
        item.name === 'scan' ? (
          <ScanButton key={item.name} item={item} focused={focusedName === item.name} onPress={() => press(item.name)} />
        ) : (
          <Tab
            key={item.name}
            item={item}
            focused={focusedName === item.name}
            badge={item.name === 'clubs' ? alerts : 0}
            onPress={() => press(item.name)}
          />
        ),
      )}
    </View>
  );
}

type TabProps = { item: NavItem; focused: boolean; onPress: () => void; badge?: number };

function Tab({ item, focused, onPress, badge = 0 }: TabProps) {
  const color = focused ? colors.primary : colors.muted;
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="tab"
      accessibilityState={{ selected: focused }}
      accessibilityLabel={badge ? `${item.title}, ${badge} new` : item.title}
      style={styles.tab}
    >
      <View style={[styles.pill, focused && styles.pillActive]}>
        <Ionicons name={focused ? item.activeIcon : item.icon} size={22} color={color} />
        {badge ? <NavBadge count={badge} /> : null}
      </View>
      <Text style={[styles.label, { color }, focused && styles.labelActive]} numberOfLines={1}>
        {item.shortTitle ?? item.title}
      </Text>
    </Pressable>
  );
}

/** A small count on a tab, such as book club invitations and polls waiting for a vote. */
export function NavBadge({ count }: { count: number }) {
  return (
    <View style={styles.badge} testID="nav-badge">
      <Text style={styles.badgeText}>{count > 9 ? '9+' : count}</Text>
    </View>
  );
}

function ScanButton({ item, focused, onPress }: TabProps) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="tab"
      accessibilityState={{ selected: focused }}
      accessibilityLabel="Scan a barcode"
      style={styles.tab}
    >
      {({ pressed }) => (
        <>
          <View style={[styles.scan, (pressed || focused) && styles.scanActive]}>
            <Ionicons name="barcode-outline" size={28} color={colors.primaryText} />
          </View>
          <Text style={[styles.label, styles.labelActive, { color: focused ? colors.primary : colors.text }]}>
            {item.title}
          </Text>
        </>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    backgroundColor: colors.surface,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
    paddingTop: 6,
    paddingHorizontal: 4,
    ...Platform.select({
      web: { boxShadow: '0 -4px 16px rgba(20, 33, 28, 0.06)' },
      default: {
        shadowColor: colors.ink,
        shadowOpacity: 0.06,
        shadowRadius: 12,
        shadowOffset: { width: 0, height: -4 },
        elevation: 8,
      },
    }),
  },
  tab: { flex: 1, alignItems: 'center', gap: 3, minHeight: 48 },
  pill: { width: '100%', maxWidth: 56, height: 30, borderRadius: radius.round, alignItems: 'center', justifyContent: 'center' },
  pillActive: { backgroundColor: colors.tint },
  label: { fontSize: typeScale.tiny, fontWeight: '500' },
  badge: {
    position: 'absolute',
    top: -2,
    right: '18%',
    minWidth: 16,
    height: 16,
    borderRadius: radius.round,
    paddingHorizontal: 4,
    backgroundColor: colors.danger,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeText: { color: colors.primaryText, fontSize: typeScale.tiny, fontWeight: '800' },
  labelActive: { fontWeight: '700' },
  scan: {
    width: SCAN_SIZE,
    height: SCAN_SIZE,
    borderRadius: SCAN_SIZE / 2,
    marginTop: -SCAN_SIZE / 2,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 4,
    borderColor: colors.surface,
    ...Platform.select({
      web: { boxShadow: '0 6px 14px rgba(31, 77, 63, 0.35)' },
      default: {
        shadowColor: colors.primary,
        shadowOpacity: 0.35,
        shadowRadius: 10,
        shadowOffset: { width: 0, height: 6 },
        elevation: 6,
      },
    }),
  },
  scanActive: { backgroundColor: colors.ink },
});
