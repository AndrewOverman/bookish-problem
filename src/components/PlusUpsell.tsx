import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { Pressable, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';

import type { SupporterBadge as Badge } from '../lib/plus';
import { colors, radius, typeScale } from './theme';

/** A card in place of a Plus feature: what it is, and a way to the upgrade page. */
export function PlusUpsell({
  title,
  text,
  compact,
  style,
}: {
  title?: string;
  text: string;
  /** One line with a link, for inside sheets and forms. */
  compact?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const open = () => router.push('/plus');
  if (compact) {
    return (
      <Text style={[styles.compact, style as object]}>
        {text}{' '}
        <Text style={styles.link} onPress={open} accessibilityRole="link">
          See Plus
        </Text>
      </Text>
    );
  }
  return (
    <View style={[styles.card, style]} testID="plus-upsell">
      <View style={styles.row}>
        <PlusMark />
        <Text style={styles.title}>{title ?? 'Part of Plus'}</Text>
      </View>
      <Text style={styles.text}>{text}</Text>
      <Pressable onPress={open} accessibilityRole="button" style={({ pressed }) => [styles.button, pressed && { opacity: 0.7 }]}>
        <Text style={styles.buttonText}>See Plus</Text>
        <Ionicons name="arrow-forward" size={16} color={colors.primaryText} />
      </Pressable>
    </View>
  );
}

/** The small "Plus" label used on locked features. */
export function PlusMark() {
  return (
    <View style={styles.mark}>
      <Text style={styles.markText}>PLUS</Text>
    </View>
  );
}

/** "Founding member" or "Plus supporter" next to a name. */
export function SupporterBadge({ badge }: { badge: Badge | null }) {
  if (!badge) return null;
  const founding = badge === 'founding';
  return (
    <View
      style={[styles.badge, founding && styles.foundingBadge]}
      accessibilityLabel={founding ? 'Founding member' : 'Plus supporter'}
      testID="supporter-badge"
    >
      <Ionicons name={founding ? 'ribbon' : 'star'} size={12} color={founding ? colors.ink : colors.primary} />
      <Text style={[styles.badgeText, founding && { color: colors.ink }]}>{founding ? 'Founding member' : 'Plus supporter'}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    gap: 8,
    padding: 16,
    borderRadius: 12,
    backgroundColor: colors.tint,
    borderWidth: 1,
    borderColor: colors.brass,
  },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  title: { fontSize: typeScale.item, fontWeight: '700', color: colors.text, flexShrink: 1 },
  text: { fontSize: typeScale.body, lineHeight: 21, color: colors.muted },
  button: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 4,
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: radius.small,
    backgroundColor: colors.primary,
  },
  buttonText: { fontSize: typeScale.body, fontWeight: '600', color: colors.primaryText },
  compact: { fontSize: typeScale.body, lineHeight: 20, color: colors.muted },
  link: { color: colors.primary, fontWeight: '600' },
  mark: { borderRadius: 4, paddingHorizontal: 5, paddingVertical: 1, backgroundColor: colors.ink },
  markText: { fontSize: typeScale.tiny, fontWeight: '800', letterSpacing: 0.8, color: colors.brass },
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
    backgroundColor: colors.tint,
  },
  foundingBadge: { backgroundColor: colors.brass },
  badgeText: { fontSize: typeScale.fine, fontWeight: '600', color: colors.primary },
});
