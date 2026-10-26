import { useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View, type StyleProp, type TextStyle } from 'react-native';

import { addDays, isoDate, parseIsoDate } from '../../lib/clubs';
import { colors, radius, typeScale, ui } from '../theme';

export type DatePreset = { label: string; days: number };

type Props = {
  label: string;
  /** Quick picks, counted in days from `from`. */
  presets: DatePreset[];
  from: Date;
  /** The chosen date, or null while what's typed isn't a usable date. */
  value: Date | null;
  onChange: (date: Date | null) => void;
  /** The earliest date allowed (inclusive). */
  min: Date;
  /** The latest date allowed (inclusive), such as today for a finish date. */
  max?: Date;
  /** Matches the label to the surrounding form, such as the book details' small capitals. */
  labelStyle?: StyleProp<TextStyle>;
};

/** A date as quick picks ("2 weeks") plus a box to type any date, as YYYY-MM-DD. */
export function DateChoice({ label, presets, from, value, onChange, min, max, labelStyle }: Props) {
  const [text, setText] = useState(value ? isoDate(value) : '');
  const typed = parseIsoDate(text);
  const tooEarly = typed !== null && isoDate(typed) < isoDate(min);
  const tooLate = typed !== null && max !== undefined && isoDate(typed) > isoDate(max);
  const invalid = text.trim() !== '' && (typed === null || tooEarly || tooLate);
  const allowed = (date: Date) => isoDate(date) >= isoDate(min) && (max === undefined || isoDate(date) <= isoDate(max));

  const choose = (date: Date) => {
    setText(isoDate(date));
    onChange(date);
  };

  const type = (next: string) => {
    setText(next);
    const date = parseIsoDate(next);
    onChange(date && allowed(date) ? date : null);
  };

  return (
    <View style={styles.wrap}>
      <Text style={[styles.label, labelStyle]}>{label}</Text>
      <View style={styles.chips}>
        {presets.map((p) => {
          const date = addDays(from, p.days);
          const on = value !== null && isoDate(value) === isoDate(date);
          return (
            <Pressable
              key={p.label}
              onPress={() => choose(date)}
              accessibilityRole="button"
              accessibilityState={{ selected: on }}
              style={[styles.chip, on && styles.chipOn]}
            >
              <Text style={[styles.chipText, on && styles.chipTextOn]}>{p.label}</Text>
            </Pressable>
          );
        })}
      </View>
      <TextInput
        style={[ui.input, styles.input, invalid && { borderColor: colors.danger }]}
        value={text}
        onChangeText={type}
        placeholder="YYYY-MM-DD"
        placeholderTextColor={colors.muted}
        autoCorrect={false}
        keyboardType="numbers-and-punctuation"
        maxLength={10}
        accessibilityLabel={label}
      />
      {invalid ? (
        <Text style={styles.error}>
          {tooEarly ? `Pick ${isoDate(min)} or later` : tooLate && max ? `Pick ${isoDate(max)} or earlier` : 'Use a date like 2026-11-30'}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 8 },
  label: { fontSize: typeScale.body, fontWeight: '700', color: colors.text },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: radius.round,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  chipOn: { backgroundColor: colors.primary, borderColor: colors.primary },
  chipText: { fontSize: typeScale.body, color: colors.text, fontWeight: '500' },
  chipTextOn: { color: colors.primaryText, fontWeight: '700' },
  input: { maxWidth: 200 },
  error: { color: colors.danger, fontSize: typeScale.fine },
});
