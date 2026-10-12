import { useNavigation } from 'expo-router';
import { useLayoutEffect, useState, type ReactNode } from 'react';
import { StyleSheet, Text, View, type LayoutChangeEvent, type StyleProp, type ViewStyle } from 'react-native';

import { useNavLayout } from './nav/navItems';
import { colors, serif } from './theme';

/** Max content widths on wide screens: forms and prompts, reading pages, and grids of books. */
export const PAGE_WIDTHS = { narrow: 560, regular: 920, wide: 1180 } as const;
export type PageWidth = keyof typeof PAGE_WIDTHS;

/** Side padding for page content on wide screens; phones keep each screen's own spacing. */
export const PAGE_GUTTER = 32;

/** True wherever the web sidebar is showing. The native apps and phone-width browsers get the phone layout. */
export function useIsWide() {
  return useNavLayout() !== 'phone';
}

/** Centers its content and caps the width on wide screens; a plain full-width view on phones. */
export function Page({
  width = 'regular',
  style,
  children,
}: {
  width?: PageWidth;
  style?: StyleProp<ViewStyle>;
  children: ReactNode;
}) {
  return <View style={[pageStyle(width, useIsWide()), style]}>{children}</View>;
}

/** The same constraint as a style, for list content containers that can't take a wrapper view. */
export function pageStyle(width: PageWidth, wide: boolean): ViewStyle | undefined {
  return wide ? { ...styles.page, maxWidth: PAGE_WIDTHS[width] + PAGE_GUTTER * 2 } : undefined;
}

/**
 * How many columns of `minColumn`-wide cards fit in the element the returned onLayout is attached to.
 * Always 1 on phones, so phone lists keep their single-column rows.
 */
export function useColumns(minColumn: number, maxColumns = 3) {
  const wide = useIsWide();
  const [width, setWidth] = useState(0);
  const onLayout = (e: LayoutChangeEvent) => setWidth(e.nativeEvent.layout.width);
  const usable = Math.min(width, PAGE_WIDTHS.wide) - PAGE_GUTTER * 2;
  const columns = wide && width > 0 ? Math.max(1, Math.min(maxColumns, Math.floor(usable / minColumn))) : 1;
  return { wide, columns, onLayout };
}

/**
 * The page title for a tab screen. On wide screens it replaces the navigation header, so the title
 * lines up with the centered content instead of sitting in the far corner. Phones keep their header.
 */
export function PageHeader({ title, subtitle, right }: { title: string; subtitle?: string | null; right?: ReactNode }) {
  const wide = useIsWide();
  const navigation = useNavigation();

  useLayoutEffect(() => {
    navigation.setOptions({ headerShown: !wide });
  }, [navigation, wide]);

  if (!wide) return null;
  return (
    <View style={styles.header}>
      <View style={styles.headerText}>
        <Text style={styles.headerTitle} accessibilityRole="header">
          {title}
        </Text>
        {subtitle ? <Text style={styles.headerSubtitle}>{subtitle}</Text> : null}
      </View>
      {right}
    </View>
  );
}

const styles = StyleSheet.create({
  page: { width: '100%', alignSelf: 'center', paddingHorizontal: PAGE_GUTTER },
  header: { flexDirection: 'row', alignItems: 'flex-end', gap: 16, paddingTop: 36, paddingBottom: 20 },
  headerText: { flex: 1, gap: 4 },
  headerTitle: {
    fontFamily: serif,
    fontSize: 34,
    fontWeight: '600',
    color: colors.text,
  },
  headerSubtitle: { fontSize: 15, color: colors.muted },
});
