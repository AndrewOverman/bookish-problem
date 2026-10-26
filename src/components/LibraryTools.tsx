import Ionicons from '@expo/vector-icons/Ionicons';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { SORT_OPTIONS, type LibrarySort } from '../lib/librarySearch';
import { useIsWide } from './layout';
import { Sheet } from './Sheet';
import { colors, radius, typeScale } from './theme';

type Props = {
  query: string;
  onQueryChange: (text: string) => void;
  sort: LibrarySort;
  onSortChange: (sort: LibrarySort) => void;
  /** False on a friend's library, which isn't "your books". */
  own?: boolean;
};

/** A search box and a sort button above a library's status chips. */
export function LibraryTools({ query, onQueryChange, sort, onSortChange, own = true }: Props) {
  const wide = useIsWide();
  const [sorting, setSorting] = useState(false);
  const [focused, setFocused] = useState(false);
  const sortLabel = SORT_OPTIONS.find((o) => o.value === sort)?.label ?? '';

  return (
    <View style={styles.row}>
      <View style={[styles.field, wide && styles.wideField, focused && styles.focused]}>
        <Ionicons name="search" size={16} color={colors.muted} />
        <TextInput
          style={styles.input}
          value={query}
          onChangeText={onQueryChange}
          placeholder={own ? 'Search your books' : 'Search these books'}
          placeholderTextColor={colors.muted}
          accessibilityLabel={`Search ${own ? 'your' : 'these'} books by title, author or tag`}
          autoCorrect={false}
          returnKeyType="search"
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
        />
        {query ? (
          <Pressable onPress={() => onQueryChange('')} accessibilityRole="button" accessibilityLabel="Clear search" hitSlop={12}>
            <Ionicons name="close-circle" size={18} color={colors.muted} />
          </Pressable>
        ) : null}
      </View>
      <Pressable
        onPress={() => setSorting(true)}
        accessibilityRole="button"
        accessibilityLabel={`Sort, ${sortLabel}`}
        style={({ pressed }) => [styles.sort, pressed && styles.pressed]}
      >
        <Ionicons name="swap-vertical" size={18} color={colors.primary} />
        {wide ? <Text style={styles.sortText}>Sort: {sortLabel}</Text> : null}
      </Pressable>

      <Sheet visible={sorting} title="Sort by" onClose={() => setSorting(false)}>
        {SORT_OPTIONS.map((o) => {
          const selected = o.value === sort;
          return (
            <Pressable
              key={o.value}
              onPress={() => {
                onSortChange(o.value);
                setSorting(false);
              }}
              accessibilityRole="radio"
              accessibilityState={{ checked: selected }}
              style={({ pressed }) => [styles.option, pressed && styles.pressed]}
            >
              <Text style={[styles.optionText, selected && styles.optionSelected]}>{o.label}</Text>
              {selected ? <Ionicons name="checkmark" size={20} color={colors.primary} /> : null}
            </Pressable>
          );
        })}
      </Sheet>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 12, paddingTop: 12 },
  field: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    minHeight: 44,
    paddingHorizontal: 12,
    borderRadius: radius.round,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  wideField: { flex: 0, flexBasis: 360, flexShrink: 1 },
  focused: { borderColor: colors.primary },
  // The field draws the focus ring, so web's own outline is dropped.
  input: { flex: 1, fontSize: typeScale.input, color: colors.text, paddingVertical: 8, outlineWidth: 0 },
  sort: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minHeight: 44,
    minWidth: 44,
    justifyContent: 'center',
    paddingHorizontal: 12,
    borderRadius: radius.round,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  sortText: { color: colors.primary, fontWeight: '600', fontSize: typeScale.body },
  pressed: { backgroundColor: colors.tint },
  option: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 48, paddingHorizontal: 4 },
  optionText: { fontSize: typeScale.body, color: colors.text },
  optionSelected: { fontWeight: '700', color: colors.primary },
});
