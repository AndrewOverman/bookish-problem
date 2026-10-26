import Ionicons from '@expo/vector-icons/Ionicons';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { friendlyError } from '../../lib/errors';
import { colors, radius, typeScale, ui } from '../theme';

const STEPS = [25, 50, 75];

type Props = {
  /** The member's latest check-in, or null before their first. */
  percent: number | null;
  onSave: (percent: number) => Promise<void>;
};

/** How far through the book you are: quick steps, Finished, or any percent typed in. */
export function CheckIn({ percent, onSave }: Props) {
  const [typed, setTyped] = useState('');
  const [saving, setSaving] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const typedValue = /^\d{1,3}$/.test(typed.trim()) ? Number(typed.trim()) : null;
  const typedOk = typedValue !== null && typedValue <= 100;

  const save = async (value: number) => {
    setSaving(value);
    setError(null);
    try {
      await onSave(value);
      setTyped('');
    } catch (e) {
      setError(friendlyError(e));
    } finally {
      setSaving(null);
    }
  };

  return (
    <View style={styles.wrap}>
      <Text style={styles.label}>
        Your progress{percent !== null ? <Text style={styles.value}>  {percent === 100 ? 'Finished' : `${percent}%`}</Text> : null}
      </Text>
      <View style={styles.row}>
        {STEPS.map((step) => (
          <Pressable
            key={step}
            onPress={() => save(step)}
            disabled={saving !== null}
            accessibilityRole="button"
            accessibilityLabel={`${step}% read`}
            accessibilityState={{ selected: percent === step }}
            style={[styles.chip, percent === step && styles.chipOn]}
          >
            <Text style={[styles.chipText, percent === step && styles.chipTextOn]}>{step}%</Text>
          </Pressable>
        ))}
        <Pressable
          onPress={() => save(100)}
          disabled={saving !== null}
          accessibilityRole="button"
          accessibilityLabel="Finished the book"
          accessibilityState={{ selected: percent === 100 }}
          // Looks like the other steps until it's picked, so it doesn't read as already chosen.
          style={[styles.chip, percent === 100 && styles.doneOn]}
        >
          {percent === 100 ? <Ionicons name="checkmark" size={14} color={colors.primaryText} /> : null}
          <Text style={[styles.chipText, percent === 100 && styles.chipTextOn]}>Finished</Text>
        </Pressable>
        <View style={styles.typed}>
          <TextInput
            style={[ui.input, styles.input]}
            value={typed}
            onChangeText={setTyped}
            onSubmitEditing={() => typedOk && save(typedValue!)}
            placeholder="%"
            placeholderTextColor={colors.muted}
            keyboardType="number-pad"
            maxLength={3}
            returnKeyType="done"
            accessibilityLabel="Percent read"
          />
          <Pressable
            onPress={() => typedOk && save(typedValue!)}
            disabled={!typedOk || saving !== null}
            accessibilityRole="button"
            accessibilityLabel="Save percent"
            style={[styles.set, (!typedOk || saving !== null) && { opacity: 0.4 }]}
          >
            <Text style={styles.setText}>Set</Text>
          </Pressable>
        </View>
      </View>
      {typed.trim() && !typedOk ? <Text style={styles.error}>Type a number from 0 to 100</Text> : null}
      {error ? <Text style={styles.error}>{error}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 8 },
  label: { fontSize: typeScale.body, fontWeight: '700', color: colors.text },
  value: { color: colors.primary },
  row: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: radius.round,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  chipOn: { backgroundColor: colors.primary, borderColor: colors.primary },
  chipText: { fontSize: typeScale.body, fontWeight: '600', color: colors.text },
  chipTextOn: { color: colors.primaryText },
  doneOn: { backgroundColor: colors.success, borderColor: colors.success },
  typed: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  input: { width: 64, paddingVertical: 6, textAlign: 'center' },
  set: { paddingHorizontal: 10, paddingVertical: 6 },
  setText: { color: colors.primary, fontWeight: '700', fontSize: typeScale.body },
  error: { color: colors.danger, fontSize: typeScale.fine },
});
