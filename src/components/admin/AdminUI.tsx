import Ionicons from '@expo/vector-icons/Ionicons';
import { router, usePathname } from 'expo-router';
import type { ComponentProps, ReactElement, ReactNode } from 'react';
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';

import { isSuspended, useIsAdmin, type AdminUser } from '../../lib/admin';
import { useAuth } from '../../lib/auth';
import { Avatar } from '../Avatar';
import { EmptyState } from '../EmptyState';
import { Page, PageHeader, useIsWide } from '../layout';
import { SignInPrompt } from '../SignInPrompt';
import { colors, ui } from '../theme';

const SECTIONS = [
  { href: '/admin', title: 'Overview', icon: 'speedometer-outline' },
  { href: '/admin/users', title: 'Users', icon: 'people-outline' },
  { href: '/admin/clubs', title: 'Book clubs', icon: 'chatbubbles-outline' },
  { href: '/admin/errors', title: 'Errors', icon: 'warning-outline' },
] as const;

/** Which section a dashboard page belongs to, e.g. /admin/users/123 → Users. */
export function adminSectionFor(pathname: string): string {
  const match = [...SECTIONS].reverse().find((s) => pathname === s.href || pathname.startsWith(`${s.href}/`));
  return match?.href ?? '/admin';
}

/** The row of dashboard sections under the page title. */
export function AdminTabs() {
  const current = adminSectionFor(usePathname());
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.tabs}>
      {SECTIONS.map((s) => {
        const active = s.href === current;
        return (
          <Pressable
            key={s.href}
            onPress={() => router.navigate(s.href as never)}
            accessibilityRole="tab"
            accessibilityState={{ selected: active }}
            style={[styles.tab, active && styles.tabActive]}
          >
            <Ionicons name={s.icon} size={16} color={active ? colors.primaryText : colors.primary} />
            <Text style={[styles.tabText, active && styles.tabTextActive]}>{s.title}</Text>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

type PageProps = {
  title: string;
  subtitle?: string | null;
  loading?: boolean;
  error?: string | null;
  onRefresh?: () => void;
  right?: ReactNode;
  children: ReactNode;
};

/**
 * A dashboard page: only for admins (everyone else gets a polite dead end; the database refuses
 * them anyway), with the title, the section tabs and pull-to-refresh.
 */
export function AdminPage({ title, subtitle, loading, error, onRefresh, right, children }: PageProps) {
  const { session } = useAuth();
  const admin = useIsAdmin(session?.user.id);
  if (!session) return <SignInPrompt what="the admin dashboard" title="Admin" />;
  if (admin === null) return <ActivityIndicator style={{ marginTop: 64 }} color={colors.primary} />;
  if (!admin) {
    return (
      <View style={ui.screen}>
        <EmptyState icon="lock-closed-outline" title="Admins only" text="This dashboard is for the people who run Bookish Problem." />
      </View>
    );
  }
  return (
    <ScrollView
      style={ui.screen}
      contentContainerStyle={{ paddingBottom: 48 }}
      refreshControl={onRefresh ? <RefreshControl refreshing={Boolean(loading)} onRefresh={onRefresh} /> : undefined}
      keyboardShouldPersistTaps="handled"
    >
      <Page width="wide">
        <PageHeader title={title} subtitle={subtitle} right={right} />
        <View style={styles.body}>
          <AdminTabs />
          {error ? <Text style={styles.error}>{error}</Text> : null}
          {loading && !error ? <ActivityIndicator style={{ marginTop: 24 }} color={colors.primary} /> : null}
          {children}
        </View>
      </Page>
    </ScrollView>
  );
}

/** A small uppercase heading over a group of tiles or a table. */
export function SectionTitle({ children, right }: { children: string; right?: ReactNode }) {
  return (
    <View style={styles.sectionRow}>
      <Text style={styles.section} accessibilityRole="header">
        {children}
      </Text>
      {right}
    </View>
  );
}

/** One number with its label, and optionally a line under it. Pressable when it leads somewhere. */
export function StatTile({ label, value, detail, onPress, tone }: {
  label: string;
  value: string;
  detail?: string | null;
  onPress?: () => void;
  tone?: 'danger';
}) {
  const content = (
    <>
      <Text style={styles.tileLabel}>{label}</Text>
      <Text style={[styles.tileValue, tone === 'danger' && { color: colors.danger }]}>{value}</Text>
      {detail ? (
        <Text style={styles.tileDetail} numberOfLines={1}>
          {detail}
        </Text>
      ) : null}
    </>
  );
  const a11y = `${label}: ${value}${detail ? `, ${detail}` : ''}`;
  return onPress ? (
    <Pressable onPress={onPress} accessibilityRole="link" accessibilityLabel={a11y} style={[ui.card, styles.tile]}>
      {content}
    </Pressable>
  ) : (
    <View accessible accessibilityLabel={a11y} style={[ui.card, styles.tile]}>
      {content}
    </View>
  );
}

export function Tiles({ children }: { children: ReactNode }) {
  return <View style={styles.tiles}>{children}</View>;
}

/** A row of choices, one (or several, with `multi`) highlighted. */
export function Chips<T extends string>({ options, selected, onSelect, label }: {
  options: { value: T; title: string }[];
  selected: T | T[];
  onSelect: (value: T) => void;
  label?: string;
}) {
  const isOn = (v: T) => (Array.isArray(selected) ? selected.includes(v) : selected === v);
  return (
    <View style={styles.chipRow} accessibilityLabel={label}>
      {label ? <Text style={styles.chipLabel}>{label}</Text> : null}
      {options.map((o) => (
        <Pressable
          key={o.value}
          onPress={() => onSelect(o.value)}
          accessibilityRole="button"
          accessibilityState={{ selected: isOn(o.value) }}
          style={[styles.chip, isOn(o.value) && styles.chipActive]}
        >
          <Text style={[styles.chipText, isOn(o.value) && styles.chipTextActive]}>{o.title}</Text>
        </Pressable>
      ))}
    </View>
  );
}

/** A coloured label such as Admin, Suspended or Crash. */
export function Badge({ text, tone = 'neutral' }: { text: string; tone?: 'neutral' | 'danger' | 'warning' | 'brand' }) {
  return (
    <View style={[styles.badge, styles[`badge_${tone}`]]}>
      <Text style={[styles.badgeText, tone === 'danger' && { color: colors.danger }]}>{text}</Text>
    </View>
  );
}

export type Column<T> = {
  title: string;
  /** Fixed width; the first column with no width takes the rest. */
  width?: number;
  align?: 'left' | 'right';
  render: (row: T) => ReactElement | string | number | null;
};

/**
 * A table with a header row. On narrow screens it scrolls sideways rather than squashing the
 * columns. Rows open `onRowPress` when given.
 */
export function DataTable<T>({ columns, rows, rowKey, onRowPress, empty = 'Nothing here yet.', rowLabel }: {
  columns: Column<T>[];
  rows: T[];
  rowKey: (row: T) => string;
  onRowPress?: (row: T) => void;
  empty?: string;
  rowLabel?: (row: T) => string;
}) {
  const wide = useIsWide();
  const minWidth = columns.reduce((sum, c) => sum + (c.width ?? 220), 0);
  const cell = (c: Column<T>) => [styles.cell, c.width ? { width: c.width } : { flex: 1, minWidth: 220 }, c.align === 'right' && styles.right];
  const table = (
    <View style={[styles.table, !wide && { minWidth }]}>
      <View style={[styles.row, styles.headRow]}>
        {columns.map((c) => (
          <Text key={c.title} style={[cell(c), styles.headText]} numberOfLines={1}>
            {c.title}
          </Text>
        ))}
      </View>
      {rows.length === 0 ? <Text style={styles.emptyRow}>{empty}</Text> : null}
      {rows.map((row) => {
        const cells = columns.map((c) => {
          const v = c.render(row);
          return (
            <View key={c.title} style={cell(c)}>
              {typeof v === 'string' || typeof v === 'number' ? (
                <Text style={[styles.cellText, c.align === 'right' && styles.num]} numberOfLines={2}>
                  {v}
                </Text>
              ) : (
                v
              )}
            </View>
          );
        });
        return onRowPress ? (
          <Pressable
            key={rowKey(row)}
            onPress={() => onRowPress(row)}
            accessibilityRole="link"
            accessibilityLabel={rowLabel?.(row)}
            style={({ pressed, hovered }: { pressed: boolean; hovered?: boolean }) => [styles.row, (pressed || hovered) && styles.rowHover]}
          >
            {cells}
          </Pressable>
        ) : (
          <View key={rowKey(row)} style={styles.row}>
            {cells}
          </View>
        );
      })}
    </View>
  );
  return wide ? table : (
    <ScrollView horizontal showsHorizontalScrollIndicator>
      {table}
    </ScrollView>
  );
}

/** Horizontal bars for a few labelled counts, e.g. books per reading status. */
export function BarList({ items }: { items: { label: string; value: number }[] }) {
  const max = Math.max(1, ...items.map((i) => i.value));
  return (
    <View style={[ui.card, { gap: 10 }]}>
      {items.map((i) => (
        <View key={i.label} style={styles.barRow} accessible accessibilityLabel={`${i.label}: ${i.value}`}>
          <Text style={styles.barLabel} numberOfLines={1}>
            {i.label}
          </Text>
          <View style={styles.barTrack}>
            <View style={[styles.barFill, { width: `${(i.value / max) * 100}%` }]} />
          </View>
          <Text style={styles.barValue}>{i.value}</Text>
        </View>
      ))}
    </View>
  );
}

/** An avatar with a name and a smaller line under it, for the first column of a table. */
export function PersonCell({ name, detail, avatarUrl }: { name: string; detail?: string | null; avatarUrl?: string | null }) {
  return (
    <View style={styles.person}>
      <Avatar url={avatarUrl} name={name} size={32} />
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={styles.personName} numberOfLines={1}>
          {name}
        </Text>
        {detail ? (
          <Text style={styles.personDetail} numberOfLines={1}>
            {detail}
          </Text>
        ) : null}
      </View>
    </View>
  );
}

/** Admin, Suspended and Unconfirmed labels for an account, or "Active". */
export function UserBadges({ user }: { user: AdminUser }) {
  const badges = [
    user.is_admin && <Badge key="admin" text="Admin" tone="brand" />,
    user.has_plus && <Badge key="plus" text="Plus" />,
    isSuspended(user) && <Badge key="suspended" text="Suspended" tone="danger" />,
    !user.email_confirmed_at && <Badge key="unconfirmed" text="Unconfirmed" tone="warning" />,
  ].filter(Boolean);
  return <View style={styles.badges}>{badges.length ? badges : <Text style={styles.ok}>Active</Text>}</View>;
}

export type IconName = ComponentProps<typeof Ionicons>['name'];

const styles = StyleSheet.create({
  body: { gap: 16, padding: 16, paddingTop: 4 },
  error: { color: colors.danger, fontSize: 15 },
  tabs: { gap: 8, paddingVertical: 2 },
  tab: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 18,
    paddingHorizontal: 14,
    paddingVertical: 8,
    backgroundColor: colors.surface,
  },
  tabActive: { backgroundColor: colors.primary, borderColor: colors.primary },
  tabText: { fontSize: 15, color: colors.primary, fontWeight: '600' },
  tabTextActive: { color: colors.primaryText },
  sectionRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, marginTop: 8 },
  section: { fontSize: 13, fontWeight: '700', color: colors.muted, textTransform: 'uppercase', letterSpacing: 0.6 },
  tiles: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  tile: { flexGrow: 1, flexBasis: 150, gap: 2, padding: 14 },
  tileLabel: { fontSize: 13, color: colors.muted },
  tileValue: { fontSize: 26, fontWeight: '700', color: colors.text, fontVariant: ['tabular-nums'] },
  tileDetail: { fontSize: 13, color: colors.muted },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 },
  chipLabel: { fontSize: 13, color: colors.muted, marginRight: 2 },
  chip: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 16,
    paddingHorizontal: 12,
    paddingVertical: 6,
    backgroundColor: colors.surface,
  },
  chipActive: { backgroundColor: colors.ink, borderColor: colors.ink },
  chipText: { fontSize: 14, color: colors.text },
  chipTextActive: { color: colors.paper, fontWeight: '600' },
  badge: { borderRadius: 6, paddingHorizontal: 6, paddingVertical: 2, alignSelf: 'flex-start' },
  badge_neutral: { backgroundColor: colors.tint },
  badge_danger: { backgroundColor: colors.dangerTint },
  badge_warning: { backgroundColor: colors.giltTint },
  badge_brand: { backgroundColor: colors.primaryTint },
  badgeText: { fontSize: 12, fontWeight: '700', color: colors.text },
  table: { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, borderRadius: 12, overflow: 'hidden' },
  row: { flexDirection: 'row', alignItems: 'center', borderTopWidth: 1, borderTopColor: colors.border, minHeight: 48 },
  headRow: { borderTopWidth: 0, backgroundColor: colors.tint, minHeight: 36 },
  rowHover: { backgroundColor: colors.background },
  cell: { paddingHorizontal: 12, paddingVertical: 8 },
  right: { alignItems: 'flex-end' },
  headText: { fontSize: 12, fontWeight: '700', color: colors.muted, textTransform: 'uppercase', letterSpacing: 0.4 },
  cellText: { fontSize: 14, color: colors.text },
  num: { fontVariant: ['tabular-nums'], textAlign: 'right' },
  emptyRow: { padding: 16, color: colors.muted, fontSize: 14 },
  badges: { flexDirection: 'row', flexWrap: 'wrap', gap: 4 },
  ok: { fontSize: 13, color: colors.muted },
  person: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  personName: { fontSize: 14, fontWeight: '600', color: colors.text },
  personDetail: { fontSize: 12, color: colors.muted },
  barRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  barLabel: { width: 120, fontSize: 14, color: colors.text },
  barTrack: { flex: 1, height: 12, borderRadius: 6, backgroundColor: colors.tint, overflow: 'hidden' },
  barFill: { height: 12, borderRadius: 6, backgroundColor: colors.primary },
  barValue: { width: 48, textAlign: 'right', fontSize: 14, fontVariant: ['tabular-nums'], color: colors.text },
});
