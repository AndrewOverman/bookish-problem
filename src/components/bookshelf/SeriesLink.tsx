import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { Pressable, StyleSheet, Text } from 'react-native';

import { positionLabel, type SeriesInfo } from '../../lib/series';
import type { Book } from '../../lib/types';
import { useBookSeries } from '../../lib/useBookSeries';
import { colors, radius, typeScale } from '../theme';

/** Opens Search on every book in the series, in reading order. */
export function openSeries(series: SeriesInfo) {
  router.navigate({
    pathname: '/search',
    params: {
      series: series.name,
      seriesKey: series.key,
    },
  });
}

/**
 * "Harry Potter series · Book 3", tappable, under a book's author. Hidden unless Open Library
 * links the book to a series, and while that is still being looked up.
 */
export function SeriesLink({ book, centered = false }: { book: Book; centered?: boolean }) {
  const series = useBookSeries(book);
  if (!series) return null;
  const place = positionLabel(series.position);
  return (
    <Pressable
      onPress={() => openSeries(series)}
      accessibilityRole="link"
      accessibilityLabel={`See every book in the ${series.name} series`}
      style={({ pressed }) => [styles.link, centered && styles.centered, pressed && { opacity: 0.7 }]}
    >
      <Ionicons name="library-outline" size={16} color={colors.primary} />
      <Text style={styles.text} numberOfLines={2}>
        <Text style={styles.name}>{series.name} series</Text>
        {place ? ` · ${place}` : ''}
      </Text>
      <Ionicons name="chevron-forward" size={14} color={colors.primary} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  link: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 6,
    marginTop: 4,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: radius.round,
    backgroundColor: colors.primaryTint,
  },
  centered: { alignSelf: 'center' },
  text: { flexShrink: 1, fontSize: typeScale.body, color: colors.primary },
  name: { fontWeight: '700' },
});
