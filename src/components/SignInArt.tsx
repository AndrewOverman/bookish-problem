import { Platform, StyleSheet, Text, View } from 'react-native';

import { colors } from './theme';

export const serif = Platform.select({
  web: 'Georgia, "Iowan Old Style", "Times New Roman", serif',
  ios: 'Georgia',
  default: 'serif',
});

const ink = '#3A2418';
const paper = '#F4ECE0';

// Decorative row of book spines: [height, width, color, has band].
const SPINES: [number, number, string, boolean][] = [
  [132, 26, '#C9A27E', false],
  [150, 34, '#8C4A2F', true],
  [118, 22, '#5B6B4E', false],
  [142, 30, '#D9C3A0', true],
  [160, 38, '#6E3B4E', true],
  [124, 24, '#B5793D', false],
  [146, 32, '#2F4858', true],
  [110, 20, '#A35D3D', false],
  [138, 28, '#7C8B6A', true],
];

function Shelf({ scale = 1 }: { scale?: number }) {
  return (
    <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <View style={styles.spines}>
        {SPINES.map(([h, w, color, band], i) => (
          <View
            key={i}
            style={[
              styles.spine,
              { height: h * scale, width: w * scale, backgroundColor: color },
              i === 3 && { transform: [{ rotate: '-6deg' }], marginLeft: 4 * scale },
            ]}
          >
            {band && <View style={[styles.band, { top: 14 * scale }]} />}
            {band && <View style={[styles.band, { bottom: 14 * scale }]} />}
          </View>
        ))}
      </View>
      <View style={[styles.plank, { height: 10 * scale }]} />
    </View>
  );
}

/** Large brand panel shown beside the form on wide screens. */
export function SignInHero() {
  return (
    <View style={styles.hero}>
      <Text style={styles.brand}>Bookish Problem</Text>
      <View style={styles.heroBody}>
        <Text style={styles.heroTitle}>Every book you own, love, and want, on one shelf.</Text>
        <Text style={styles.heroText}>
          Scan a barcode to catalogue a book, track what you&apos;re reading, and see what your friends are reading too.
        </Text>
      </View>
      <Shelf />
    </View>
  );
}

/** Compact brand header shown above the form on phones. */
export function SignInBadge() {
  return (
    <View style={styles.badge}>
      <Shelf scale={0.32} />
      <Text style={[styles.brand, { color: colors.primary, fontSize: 18 }]}>Bookish Problem</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  hero: {
    flex: 1,
    backgroundColor: ink,
    paddingHorizontal: 56,
    paddingVertical: 48,
    justifyContent: 'space-between',
  },
  brand: { fontFamily: serif, fontSize: 20, fontWeight: '700', color: paper, letterSpacing: 0.3 },
  heroBody: { maxWidth: 460, gap: 16 },
  heroTitle: { fontFamily: serif, fontSize: 40, lineHeight: 48, color: paper, fontWeight: '600' },
  heroText: { fontSize: 16, lineHeight: 24, color: '#CDBBA6' },
  spines: { flexDirection: 'row', alignItems: 'flex-end', gap: 3, paddingLeft: 8 },
  spine: { borderTopLeftRadius: 2, borderTopRightRadius: 2 },
  band: { position: 'absolute', left: 0, right: 0, height: 3, backgroundColor: 'rgba(255,255,255,0.35)' },
  plank: { backgroundColor: '#6B4630', borderRadius: 2, maxWidth: 360 },
  badge: { alignItems: 'center', gap: 10, marginBottom: 8 },
});
