import Ionicons from '@expo/vector-icons/Ionicons';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { colors } from '../theme';

const GOLD = '#C9A227';

/** Five stars, filled up to `value`. With `onRate` each star can be tapped; otherwise it's read-only. */
export function StarRating({ value, onRate, size = 22 }: { value: number; onRate?: (n: number) => void; size?: number }) {
  return (
    <View style={styles.row} accessibilityLabel={onRate ? undefined : `${value} out of 5 stars`}>
      {[1, 2, 3, 4, 5].map((n) => {
        const icon = value >= n ? 'star' : value >= n - 0.5 ? 'star-half' : 'star-outline';
        return onRate ? (
          <Pressable
            key={n}
            onPress={() => onRate(n)}
            accessibilityRole="button"
            accessibilityLabel={`${n} ${n === 1 ? 'star' : 'stars'}`}
            accessibilityState={{ selected: value === n }}
            hitSlop={4}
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
  average: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  averageText: { fontSize: 13, color: colors.muted },
});
