import { StyleSheet, Text, View } from 'react-native';

import { colors, fonts, typeScale } from './theme';

// Decorative row of book spines: [height, width, color, has band].
const SPINES: [number, number, string, boolean][] = [
  [132, 26, '#D9B866', false],
  [150, 34, '#7A2E2E', true],
  [118, 22, '#C5CDBF', false],
  [142, 30, '#B8923A', true],
  [160, 38, '#3B4A9C', true],
  [124, 24, '#E6D3A3', false],
  [146, 32, '#5B3A5E', true],
  [110, 20, '#A4513B', false],
  [138, 28, '#8FA89A', true],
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
      <Text style={[styles.brand, { color: colors.primary, fontSize: typeScale.item }]}>Bookish Problem</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  hero: {
    flex: 1,
    backgroundColor: colors.ink,
    paddingHorizontal: 56,
    paddingVertical: 48,
    justifyContent: 'space-between',
  },
  brand: { ...fonts.brand, fontSize: typeScale.section, color: colors.paper },
  heroBody: { maxWidth: 460, gap: 16 },
  heroTitle: { ...fonts.title, fontSize: typeScale.hero, lineHeight: 44, color: colors.paper },
  heroText: { fontSize: typeScale.item, lineHeight: 25, color: colors.paper, opacity: 0.8 },
  spines: { flexDirection: 'row', alignItems: 'flex-end', gap: 3, paddingLeft: 8 },
  spine: { borderTopLeftRadius: 2, borderTopRightRadius: 2 },
  band: { position: 'absolute', left: 0, right: 0, height: 3, backgroundColor: 'rgba(255,255,255,0.35)' },
  plank: { backgroundColor: colors.brass, borderRadius: 2, maxWidth: 360 },
  badge: { alignItems: 'center', gap: 10, marginBottom: 8 },
});
