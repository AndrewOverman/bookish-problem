import Ionicons from '@expo/vector-icons/Ionicons';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View, type StyleProp, type ViewStyle } from 'react-native';

import { createCustomStatus, deleteCustomStatus } from '../lib/collection';
import {
  checkStatusName,
  countByStatus,
  MAX_STATUS_LENGTH,
  useCustomStatuses,
  type StatusFilterValue,
} from '../lib/statuses';
import { READING_STATUS_LABELS, type ReadingStatus, type UserBook } from '../lib/types';
import { colors } from './theme';

export type { StatusFilterValue } from '../lib/statuses';

const BUILT_IN = Object.keys(READING_STATUS_LABELS) as ReadingStatus[];

type Props = {
  value: StatusFilterValue;
  onChange: (v: StatusFilterValue) => void;
  /** The books being filtered; each chip shows how many of them it matches. */
  items: Pick<UserBook, 'reading_status' | 'custom_status_id' | 'custom_status'>[];
  /** Whose statuses to show alongside the built-in ones. */
  ownerId?: string;
  /** Shows the + for adding a status, and lets the selected one of your own be deleted. */
  editable?: boolean;
  /** Called after a status is added or deleted, so the books can be reloaded. */
  onStatusesChanged?: () => void;
  style?: StyleProp<ViewStyle>;
};

/** Status chips with counts, then the collector's own statuses and a + to add another. */
export function StatusFilter({ value, onChange, items, ownerId, editable, onStatusesChanged, style }: Props) {
  const { statuses, setStatuses } = useCustomStatuses(ownerId);
  const [adding, setAdding] = useState(false);
  const [draft, setDraft] = useState('');
  const [confirming, setConfirming] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const counts = countByStatus(items);

  const chips: { key: StatusFilterValue; label: string; custom: boolean }[] = [
    { key: 'all', label: 'All', custom: false },
    ...BUILT_IN.map((s) => ({ key: s, label: READING_STATUS_LABELS[s], custom: false })),
    ...statuses.map((s) => ({ key: s.id, label: s.label, custom: true })),
  ];

  function closeComposer() {
    setAdding(false);
    setDraft('');
    setError(null);
  }

  async function add() {
    if (!draft.trim()) return closeComposer();
    let label: string;
    try {
      label = checkStatusName(draft, statuses);
    } catch (e) {
      return setError(e instanceof Error ? e.message : String(e));
    }
    setBusy(true);
    try {
      const created = await createCustomStatus(label);
      setStatuses((list) => [...list, created]);
      closeComposer();
      onStatusesChanged?.();
    } catch (e) {
      setError(`Couldn’t add the status. ${e instanceof Error ? e.message : String(e)}`);
    } finally {
      setBusy(false);
    }
  }

  async function remove(id: string) {
    setBusy(true);
    setError(null);
    try {
      await deleteCustomStatus(id);
      setStatuses((list) => list.filter((s) => s.id !== id));
      setConfirming(null);
      if (value === id) onChange('all');
      onStatusesChanged?.();
    } catch (e) {
      setError(`Couldn’t delete the status. ${e instanceof Error ? e.message : String(e)}`);
    } finally {
      setBusy(false);
    }
  }

  const toDelete = statuses.find((s) => s.id === confirming);

  return (
    <View style={[styles.wrap, style]}>
      <View style={styles.filters}>
        {chips.map(({ key, label, custom }) => {
          const active = value === key;
          const count = counts[key] ?? 0;
          return (
            <View key={key} style={[styles.chip, active && styles.chipActive]}>
              <Pressable
                onPress={() => onChange(key)}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
                accessibilityLabel={`${label}, ${count} ${count === 1 ? 'book' : 'books'}`}
                style={styles.chipPress}
              >
                <Text style={[styles.chipText, active && styles.chipTextActive]}>{`${label} (${count})`}</Text>
              </Pressable>
              {editable && custom && active ? (
                <Pressable
                  onPress={() => setConfirming(key)}
                  disabled={busy}
                  accessibilityRole="button"
                  accessibilityLabel={`Delete status ${label}`}
                  hitSlop={8}
                  style={styles.remove}
                >
                  <Ionicons name="close" size={14} color={colors.primaryText} />
                </Pressable>
              ) : null}
            </View>
          );
        })}
        {editable && ownerId ? (
          adding ? (
            <View style={[styles.chip, styles.composer]}>
              <TextInput
                autoFocus
                value={draft}
                onChangeText={(t) => {
                  setDraft(t);
                  setError(null);
                }}
                onSubmitEditing={add}
                onBlur={() => !draft.trim() && closeComposer()}
                submitBehavior="submit"
                returnKeyType="done"
                maxLength={MAX_STATUS_LENGTH}
                editable={!busy}
                placeholder="New status"
                placeholderTextColor={colors.muted}
                accessibilityLabel="New status name"
                accessibilityHint="Press return to add it."
                style={styles.input}
              />
              <Pressable onPress={add} disabled={busy} accessibilityRole="button" accessibilityLabel="Save status" hitSlop={8}>
                <Ionicons name="checkmark" size={18} color={colors.primary} />
              </Pressable>
            </View>
          ) : (
            <Pressable
              onPress={() => {
                setAdding(true);
                setConfirming(null);
              }}
              accessibilityRole="button"
              accessibilityLabel="Add a status"
              style={({ pressed }) => [styles.chip, styles.add, pressed && styles.pressed]}
            >
              <Ionicons name="add" size={18} color={colors.primary} />
            </Pressable>
          )
        ) : null}
      </View>

      {toDelete ? (
        <View style={styles.confirm} accessibilityLiveRegion="polite">
          <Text style={styles.confirmText}>
            Delete “{toDelete.label}”? Its books go back to their usual status.
          </Text>
          <Pressable onPress={() => remove(toDelete.id)} disabled={busy} accessibilityRole="button" hitSlop={8}>
            <Text style={styles.confirmDelete}>Delete</Text>
          </Pressable>
          <Pressable onPress={() => setConfirming(null)} accessibilityRole="button" hitSlop={8}>
            <Text style={styles.confirmCancel}>Cancel</Text>
          </Pressable>
        </View>
      ) : null}
      {error ? (
        <Text style={styles.error} accessibilityLiveRegion="polite">
          {error}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { padding: 12, gap: 8 },
  filters: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 16,
    backgroundColor: colors.surface,
  },
  chipPress: { paddingHorizontal: 12, paddingVertical: 6 },
  chipActive: { backgroundColor: colors.primary, borderColor: colors.primary },
  chipText: { color: colors.text, fontSize: 14 },
  chipTextActive: { color: colors.primaryText, fontWeight: '600' },
  remove: { marginLeft: -6, paddingRight: 10, paddingVertical: 6 },
  add: { paddingHorizontal: 10, paddingVertical: 5, borderStyle: 'dashed', borderColor: colors.brass },
  pressed: { backgroundColor: colors.tint },
  composer: { paddingLeft: 12, paddingRight: 8, gap: 6, borderColor: colors.primary },
  // The chip's border shows focus, so web's default outline is dropped.
  input: { minWidth: 110, fontSize: 14, color: colors.text, paddingVertical: 6, outlineWidth: 0 },
  confirm: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 12 },
  confirmText: { color: colors.text, fontSize: 14, flexShrink: 1 },
  confirmDelete: { color: colors.danger, fontSize: 14, fontWeight: '700' },
  confirmCancel: { color: colors.muted, fontSize: 14, fontWeight: '600' },
  error: { color: colors.danger, fontSize: 13 },
});
