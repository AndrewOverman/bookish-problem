import Ionicons from '@expo/vector-icons/Ionicons';
import { router, useNavigation, type Href } from 'expo-router';
import { useLayoutEffect, useState, type ReactNode } from 'react';
import {
  Pressable,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
  type LayoutChangeEvent,
  type PressableStateCallbackType,
  type StyleProp,
  type ViewStyle,
} from 'react-native';

import { RAIL_WIDTH, SIDEBAR_WIDTH, useNavLayout } from './nav/navItems';
import { colors, fonts, typeScale } from './theme';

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
  return <View style={[usePageStyle(width), style]}>{children}</View>;
}

/**
 * The same constraint as a style, for list content containers that can't take a wrapper view.
 * Given the width of the area beside the sidebar, narrower pages start at the same left edge as the
 * widest ones (Library, Search), so the title doesn't jump sideways between pages.
 */
export function pageStyle(width: PageWidth, wide: boolean, areaWidth?: number): ViewStyle | undefined {
  if (!wide) return undefined;
  const maxWidth = PAGE_WIDTHS[width] + PAGE_GUTTER * 2;
  if (areaWidth === undefined) return { ...styles.page, maxWidth };
  const left = Math.max(0, (areaWidth - (PAGE_WIDTHS.wide + PAGE_GUTTER * 2)) / 2);
  return { ...styles.page, maxWidth, alignSelf: 'flex-start', marginLeft: left };
}

/** pageStyle for this window: undefined on phones, and lined up with the widest pages on wide screens. */
export function usePageStyle(width: PageWidth): ViewStyle | undefined {
  const layout = useNavLayout();
  const window = useWindowDimensions().width;
  const sidebar = layout === 'sidebar' ? SIDEBAR_WIDTH : layout === 'rail' ? RAIL_WIDTH : 0;
  return pageStyle(width, layout !== 'phone', window - sidebar);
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

/** Where a detail page's back button goes when there's no page to go back to (a link or a refresh). */
export type ParentPage = { label: string; href: Href };

function goBack(navigation: { canGoBack(): boolean; goBack(): void }, href: Href) {
  if (navigation.canGoBack()) navigation.goBack();
  else router.navigate(href);
}

/**
 * Header setup for a page pushed over the tabs (a book, a friend, a club). Wide screens hide the
 * navigation bar in favour of DetailHeader. Phones keep the bar, and get a back arrow to the parent
 * page when there's no history, such as after opening a link or relaunching the home-screen app.
 */
export function useDetailNav({ label, href }: ParentPage) {
  const wide = useIsWide();
  const navigation = useNavigation();
  const canGoBack = navigation.canGoBack();

  useLayoutEffect(() => {
    navigation.setOptions({
      headerShown: !wide,
      headerLeft:
        wide || canGoBack
          ? undefined
          : () => (
              <Pressable
                onPress={() => goBack(navigation, href)}
                accessibilityRole="button"
                accessibilityLabel={`Back to ${label}`}
                hitSlop={8}
                style={styles.headerBack}
              >
                <Ionicons name="chevron-back" size={26} color={colors.primary} />
              </Pressable>
            ),
    });
  }, [navigation, wide, canGoBack, label, href]);
}

/**
 * The title block for a detail page on wide screens, matching PageHeader on the tab pages, with a
 * small back link above it. Draws nothing on phones, which keep the navigation bar.
 */
export function DetailHeader({
  title,
  subtitle,
  right,
  parent,
}: {
  title?: string;
  subtitle?: string | null;
  right?: ReactNode;
  parent: ParentPage;
}) {
  const wide = useIsWide();
  const navigation = useNavigation();
  if (!wide) return null;
  // With history the link goes back wherever you came from, so it doesn't name a page.
  const label = navigation.canGoBack() ? 'Back' : parent.label;
  return (
    <View style={[styles.detailHeader, !title && styles.backOnly]}>
      <Pressable
        onPress={() => goBack(navigation, parent.href)}
        accessibilityRole="link"
        accessibilityLabel={label === 'Back' ? 'Back' : `Back to ${label}`}
        style={({ pressed, hovered }: PressableStateCallbackType & { hovered?: boolean }) => [
          styles.backLink,
          (pressed || hovered) && styles.backLinkActive,
        ]}
      >
        <Ionicons name="chevron-back" size={16} color={colors.primary} />
        <Text style={styles.backText}>{label}</Text>
      </Pressable>
      {title ? (
        <View style={styles.headerRow}>
          <View style={styles.headerText}>
            <Text style={styles.headerTitle} accessibilityRole="header">
              {title}
            </Text>
            {subtitle ? <Text style={styles.headerSubtitle}>{subtitle}</Text> : null}
          </View>
          {right}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  page: { width: '100%', alignSelf: 'center', paddingHorizontal: PAGE_GUTTER },
  header: { flexDirection: 'row', alignItems: 'flex-end', gap: 16, paddingTop: 36, paddingBottom: 20 },
  headerText: { flex: 1, gap: 4 },
  headerTitle: {
    ...fonts.title,
    fontSize: typeScale.hero,
    color: colors.text,
  },
  headerSubtitle: { fontSize: typeScale.body, color: colors.muted },
  headerBack: { paddingHorizontal: 12 },
  detailHeader: { gap: 10, paddingTop: 20, paddingBottom: 20 },
  backOnly: { paddingBottom: 16 },
  headerRow: { flexDirection: 'row', alignItems: 'flex-end', gap: 16 },
  backLink: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 2,
    minHeight: 32,
    paddingLeft: 2,
    paddingRight: 8,
    marginLeft: -4,
    borderRadius: 6,
  },
  backLinkActive: { backgroundColor: colors.tint },
  backText: { color: colors.primary, fontSize: typeScale.body, fontWeight: '600' },
});
