import { Appearance, Platform, StyleSheet } from 'react-native';

/**
 * Bookcloth: colours from a library's bindings. Buckram green for actions, endpaper for the page,
 * gilt only where a spine would carry foil (the bookcase and Finished), stamp blue for dates and loans.
 */
const light = {
  background: '#EEF0EA', // endpaper
  surface: '#F9FAF6',
  text: '#1C2321',
  muted: '#5E6762',
  border: '#D3D8CF',
  primary: '#1F4D3F', // buckram
  primaryText: '#FFFFFF',
  primaryTint: '#DCE7E0',
  danger: '#B3261E',
  dangerTint: '#F8E5E2',
  dangerBorder: '#EBC2BC',
  success: '#2E6B4A',
  successTint: '#DDEBE0',
  gilt: '#B8923A',
  giltTint: '#EFE5CC',
  stamp: '#3B4A9C',
  scrim: 'rgba(20, 33, 28, 0.5)',
  // Navigation chrome: a buckram panel with gilt highlights, like the sign-in hero.
  ink: '#1F4D3F',
  paper: '#EEF0EA',
  brass: '#D9B866',
  tint: '#E1E6DD',
  // The open book's pages on wide screens.
  page: '#FBFBF7',
};

export type Palette = typeof light;

const dark: Palette = {
  background: '#14211C',
  surface: '#1C2B25',
  text: '#E6EAE3',
  muted: '#A3ACA6',
  border: '#2F4039',
  primary: '#8CC4AC',
  primaryText: '#10201A',
  primaryTint: '#24382F',
  danger: '#F2B8B5',
  dangerTint: '#3A2220',
  dangerBorder: '#6B3530',
  success: '#86C79F',
  successTint: '#1F3A2B',
  gilt: '#D4AF5A',
  giltTint: '#3A3320',
  stamp: '#A9B5F2',
  scrim: 'rgba(0, 0, 0, 0.6)',
  ink: '#0E1814',
  paper: '#E6EAE3',
  brass: '#D9B866',
  tint: '#24342D',
  page: '#1C2B25',
};

/**
 * Light or dark, read once when the app starts: styles are built from these colours when each file
 * loads. The web reloads when the system setting flips so the page follows it; the phone apps pick
 * the change up the next time they open.
 */
export const scheme: 'light' | 'dark' = Appearance.getColorScheme() === 'dark' ? 'dark' : 'light';

if (Platform.OS === 'web' && typeof window !== 'undefined' && window.matchMedia) {
  window.matchMedia('(prefers-color-scheme: dark)').addEventListener?.('change', () => window.location.reload());
}

export const colors: Palette = scheme === 'dark' ? dark : light;

/** Badges drawn on covers and spines, which look the same in light and dark. */
export const marks = { finished: '#A07E2C', loan: '#3B4A9C' };

/** Six sizes, plus 16 for text fields so Safari doesn't zoom in when one is focused. */
export const typeScale = {
  // Tab bar labels, count badges and chart axes only.
  tiny: 11,
  fine: 13,
  body: 15,
  input: 16,
  item: 17,
  section: 22,
  page: 28,
  hero: 36,
};

export const radius = { small: 6, card: 12, round: 999 };

/**
 * Literata, made for reading books on screens: book titles, page titles and the brand. Custom fonts
 * carry their weight in the family name, so these set fontWeight back to normal to stop browsers
 * thickening them a second time. The web lists Georgia behind it while the font loads.
 */
const literata = (family: string) =>
  Platform.select({ web: `${family}, Georgia, "Times New Roman", serif`, default: family });

export const fonts = StyleSheet.create({
  book: { fontFamily: literata('Literata_400Regular'), fontWeight: 'normal' },
  bookItalic: { fontFamily: literata('Literata_400Regular_Italic'), fontWeight: 'normal', fontStyle: 'normal' },
  title: { fontFamily: literata('Literata_600SemiBold'), fontWeight: 'normal' },
  brand: { fontFamily: literata('Literata_700Bold'), fontWeight: 'normal' },
});

/** The one shadow, for things that float over the page: toasts, banners and sheets. */
export const floating = Platform.select({
  web: { boxShadow: '0 8px 24px rgba(20, 33, 28, 0.18)' },
  default: {
    shadowColor: '#000',
    shadowOpacity: 0.18,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 6 },
    elevation: 6,
  },
}) as object;

export const ui = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  content: { padding: 16, gap: 12 },
  title: { ...fonts.title, fontSize: typeScale.section, color: colors.text },
  subtitle: { fontSize: typeScale.body, color: colors.muted },
  body: { fontSize: typeScale.body, color: colors.text },
  // A sentence-case heading over a group of rows or fields.
  label: { fontSize: typeScale.body, fontWeight: '600', color: colors.text },
  input: {
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: radius.small,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: typeScale.input,
    color: colors.text,
  },
  card: {
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: radius.card,
    padding: 12,
  },
  // A plain row in a list on the page background, divided from the next one by a rule.
  row: {
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  empty: { textAlign: 'center', color: colors.muted, marginTop: 48, fontSize: typeScale.body },
});
