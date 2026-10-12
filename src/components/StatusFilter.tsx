import { Pressable, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';

import { READING_STATUS_LABELS, type ReadingStatus } from '../lib/types';
import { colors } from './theme';

export type StatusFilterValue = ReadingStatus | 'all';

const FILTERS: StatusFilterValue[] = ['all', 'reading', 'want_to_read', 'read', 'did_not_finish'];

type Props = {
  value: StatusFilterValue;
  onChange: (v: StatusFilterValue) => void;
  total: number;
  style?: StyleProp<ViewStyle>;
};

export function StatusFilter({ value, onChange, total, style }: Props) {
  return (
    <View style={[styles.filters, style]}>
      {FILTERS.map((f) => (
        <Pressable key={f} onPress={() => onChange(f)} style={[styles.chip, value === f && styles.chipActive]}>
          <Text style={[styles.chipText, value === f && styles.chipTextActive]}>
            {f === 'all' ? `All (${total})` : READING_STATUS_LABELS[f]}
          </Text>
        </Pressable>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  filters: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, padding: 12 },
  chip: { borderWidth: 1, borderColor: colors.border, borderRadius: 16, paddingHorizontal: 12, paddingVertical: 6, backgroundColor: colors.surface },
  chipActive: { backgroundColor: colors.primary, borderColor: colors.primary },
  chipText: { color: colors.text, fontSize: 14 },
  chipTextActive: { color: colors.primaryText, fontWeight: '600' },
});
