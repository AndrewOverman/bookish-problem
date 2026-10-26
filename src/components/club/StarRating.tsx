import Ionicons from '@expo/vector-icons/Ionicons';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { colors, typeScale } from '../theme';

const GOLD = colors.gilt;

/** Five stars, filled up to `value`. With `onRate` each star can be tapped; otherwise it's read-only. */
export function StarRating({ value, onRate, size = 22 }: { value: number; onRate?: (n: number) => void; size?: number }) {
  return (
    <View
      style={[styles.row, onRate && styles.tappableRow]}
      accessible={!onRate}
      accessibilityRole={onRate ? 'radiogroup' : undefined}
      accessibilityLabel={onRate ? (value ? `Your rating, ${value} of 5` : 'Your rating, not rated') : `${value} out of 5 stars`}
    >
      {[1, 2, 3, 4, 5].map((n) => {
        const icon = value >= n ? 'star' : value >= n - 0.5 ? 'star-half' : 'star-outline';
        return onRate ? (
          <Pressable
            key={n}
            onPress={() => onRate(n)}
            accessibilityRole="radio"
            accessibilityLabel={`${n} ${n === 1 ? 'star' : 'stars'}`}
            accessibilityState={{ checked: value === n }}
            // Padding brings each star up to a 44-point target.
            style={{ padding: Math.max(4, (44 - size) / 2) }}
          >
            <Ionicons name={icon} size={size} color={GOLD} />
          </Pressable>
        ) : (
          <Ionicons key={n} name={icon} size={size} color={GOLD} />
        );
      })}
    </View>
  );
}

/** "★ 4.3 from 3 members" for a club book, or nothing before anyone rates it. */
export function AverageRating({ rating }: { rating: { average: number; count: number } | null }) {
  if (!rating) return null;
  return (
    <View style={styles.average}>
      <StarRating value={rating.average} size={14} />
      <Text style={styles.averageText}>
        {rating.average.toFixed(1)} from {rating.count} {rating.count === 1 ? 'member' : 'members'}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: 4 },
  tappableRow: { gap: 0, marginLeft: -11 },
  average: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  averageText: { fontSize: typeScale.fine, color: colors.muted },
});
