import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { colors, typeScale } from '../theme';

export type DetailTab<K extends string> = { key: K; label: string };

type Props<K extends string> = {
  tabs: DetailTab<K>[];
  active: K;
  onChange: (key: K) => void;
};

/**
 * The tabs that split a book's details into short pages, so nothing needs a long scroll.
 * Underlined like the Library and Wishlist tabs on a friend's page; scrolls sideways if the
 * labels don't fit.
 */
export function DetailTabs<K extends string>({ tabs, active, onChange }: Props<K>) {
  return (
    <View style={styles.bar}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.row} accessibilityRole="tablist">
        {tabs.map((t) => {
          const selected = t.key === active;
          return (
            <Pressable
              key={t.key}
              accessibilityRole="tab"
              accessibilityState={{ selected }}
              onPress={() => onChange(t.key)}
              style={({ pressed }) => [styles.tab, selected && styles.selected, pressed && { opacity: 0.7 }]}
            >
              <Text style={[styles.label, selected && styles.selectedLabel]} numberOfLines={1}>
                {t.label}
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  bar: { borderBottomWidth: 1, borderBottomColor: colors.border },
  row: { flexGrow: 1 },
  tab: {
    flexGrow: 1,
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 44,
    paddingHorizontal: 12,
    marginBottom: -1,
    borderBottomWidth: 2,
    borderBottomColor: 'transparent',
  },
  selected: { borderBottomColor: colors.primary },
  label: { fontSize: typeScale.body, color: colors.muted },
  selectedLabel: { color: colors.primary, fontWeight: '700' },
});
