import Ionicons from '@expo/vector-icons/Ionicons';
import { useState, type ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View, type StyleProp, type ViewStyle } from 'react-native';

import { createCustomStatus, deleteCustomStatus } from '../lib/collection';
import { friendlyError } from '../lib/errors';
import {
  checkStatusName,
  countByStatus,
  MAX_CUSTOM_STATUSES,
  MAX_STATUS_LENGTH,
  STATUS_LIMIT_MESSAGE,
  statusNameProblem,
  useCustomStatuses,
  type StatusFilterValue,
} from '../lib/statuses';
import { READING_STATUS_LABELS, type ReadingStatus, type UserBook } from '../lib/types';
import { ConfirmDialog } from './ConfirmDialog';
import { useIsWide } from './layout';
import { colors, radius, typeScale } from './theme';

export type { StatusFilterValue } from '../lib/statuses';

const BUILT_IN = Object.keys(READING_STATUS_LABELS) as ReadingStatus[];
/** The character counter shows once a name gets this close to the limit. */
const COUNTER_FROM = MAX_STATUS_LENGTH - 5;

type Props = {
  value: StatusFilterValue;
  /** direction is +1 when the picked chip is right of the current one, -1 when left, 0 otherwise. */
  onChange: (v: StatusFilterValue, direction?: number) => void;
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
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const counts = countByStatus(items);
  const full = statuses.length >= MAX_CUSTOM_STATUSES;
  // Checked as they type, so a name that can't be saved is flagged before they try.
  const problem = statusNameProblem(draft, statuses);
  const atLimit = draft.length >= MAX_STATUS_LENGTH;
  const canSave = !!draft.trim() && !problem && !busy;
  const composerMessage = problem ?? error ?? (atLimit ? `That’s the ${MAX_STATUS_LENGTH}-character limit.` : null);

  const chips: { key: StatusFilterValue; label: string; custom: boolean }[] = [
    { key: 'all', label: 'All', custom: false },
    ...BUILT_IN.map((s) => ({ key: s, label: READING_STATUS_LABELS[s], custom: false })),
    ...statuses.map((s) => ({ key: s.id, label: s.label, custom: true })),
  ];

  const chipIndex = (key: StatusFilterValue) => chips.findIndex((c) => c.key === key);

  function closeComposer() {
    setAdding(false);
    setDraft('');
    setError(null);
  }

  async function add() {
    if (!draft.trim()) return closeComposer();
    if (problem) return;
    let label: string;
    try {
      label = checkStatusName(draft, statuses);
    } catch (e) {
      return setError(friendlyError(e));
    }
    setBusy(true);
    try {
      const created = await createCustomStatus(label);
      setStatuses((list) => [...list, created]);
      closeComposer();
      onStatusesChanged?.();
    } catch (e) {
      setError(`Couldn’t add the status. ${friendlyError(e)}`);
    } finally {
      setBusy(false);
    }
  }

  async function remove(id: string) {
    setBusy(true);
    setDeleteError(null);
    try {
      await deleteCustomStatus(id);
      setStatuses((list) => list.filter((s) => s.id !== id));
      setConfirming(null);
      if (value === id) onChange('all');
      onStatusesChanged?.();
    } catch (e) {
      setDeleteError(`Couldn’t delete the status. ${friendlyError(e)}`);
    } finally {
      setBusy(false);
    }
  }

  const toDelete = statuses.find((s) => s.id === confirming);
  const moving = toDelete ? (counts[toDelete.id] ?? 0) : 0;

  function cancelDelete() {
    setConfirming(null);
    setDeleteError(null);
  }

  return (
    <View style={[styles.wrap, style]}>
      <ChipRow>
        {chips.map(({ key, label, custom }) => {
          const active = value === key;
          const count = counts[key] ?? 0;
          return (
            <View key={key} style={[styles.chip, active && styles.chipActive]}>
              <Pressable
                onPress={() => onChange(key, Math.sign(chipIndex(key) - chipIndex(value)))}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
                accessibilityLabel={`${label}, ${count} ${count === 1 ? 'book' : 'books'}`}
                hitSlop={{ top: 4, bottom: 4 }}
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
            <View style={[styles.chip, styles.composer, (problem || atLimit) && styles.composerInvalid]}>
              <TextInput
                autoFocus
                value={draft}
                onChangeText={(t) => {
                  // maxLength stops typing past the limit; this also trims a longer paste.
                  setDraft(t.slice(0, MAX_STATUS_LENGTH));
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
                accessibilityHint={`Up to ${MAX_STATUS_LENGTH} characters. Press return to add it.`}
                aria-invalid={!!problem}
                style={styles.input}
              />
              {draft.length >= COUNTER_FROM ? (
                <Text style={[styles.counter, atLimit && styles.counterFull]} accessibilityLabel={`${draft.length} of ${MAX_STATUS_LENGTH} characters`}>
                  {`${draft.length}/${MAX_STATUS_LENGTH}`}
                </Text>
              ) : null}
              <Pressable
                onPress={add}
                disabled={!canSave}
                accessibilityRole="button"
                accessibilityLabel="Save status"
                accessibilityState={{ disabled: !canSave }}
                hitSlop={8}
              >
                <Ionicons name="checkmark" size={18} color={canSave ? colors.primary : colors.border} />
              </Pressable>
            </View>
          ) : (
            <Pressable
              onPress={() => {
                setAdding(true);
                setConfirming(null);
              }}
              disabled={full}
              accessibilityRole="button"
              accessibilityLabel="Add a status"
              accessibilityState={{ disabled: full }}
              accessibilityHint={full ? STATUS_LIMIT_MESSAGE : undefined}
              style={({ pressed }) => [styles.chip, styles.add, full && styles.addFull, pressed && styles.pressed]}
            >
              <Ionicons name="add" size={18} color={full ? colors.muted : colors.primary} />
            </Pressable>
          )
        ) : null}
      </ChipRow>

      {adding && composerMessage ? (
        <Text style={styles.error} accessibilityLiveRegion="polite">
          {composerMessage}
        </Text>
      ) : null}
      {editable && ownerId && full && !adding ? (
        <Text style={styles.note}>{`${STATUS_LIMIT_MESSAGE} Delete one of yours to add another.`}</Text>
      ) : null}

      <ConfirmDialog
        visible={!!toDelete}
        title={toDelete ? `Delete “${toDelete.label}”?` : ''}
        message={
          moving === 0
            ? 'No books have this status.'
            : `${moving === 1 ? '1 book goes' : `${moving} books go`} back to ${moving === 1 ? 'its' : 'their'} usual status.`
        }
        confirmLabel="Delete"
        onConfirm={() => toDelete && remove(toDelete.id)}
        onCancel={cancelDelete}
        busy={busy}
        error={deleteError}
      />
    </View>
  );
}

/** The chips: one row that scrolls sideways on phones, so the shelves stay near the top; wrapped rows on wide screens. */
function ChipRow({ children }: { children: ReactNode }) {
  const wide = useIsWide();
  if (wide) return <View style={styles.filters}>{children}</View>;
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      keyboardShouldPersistTaps="handled"
      style={styles.chipScroll}
      contentContainerStyle={styles.chipRow}
    >
      {children}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  wrap: { padding: 12, gap: 8 },
  filters: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  // Runs to the screen edges, so chips scroll out of view rather than being clipped at the padding.
  chipScroll: { marginHorizontal: -12 },
  chipRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 12 },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.round,
    backgroundColor: colors.surface,
  },
  // About 40 points tall, with hitSlop making up the rest of the 44-point target.
  chipPress: { paddingHorizontal: 12, paddingVertical: 10 },
  chipActive: { backgroundColor: colors.primary, borderColor: colors.primary },
  chipText: { color: colors.text, fontSize: typeScale.body },
  chipTextActive: { color: colors.primaryText, fontWeight: '600' },
  remove: { marginLeft: -6, paddingRight: 10, paddingVertical: 10 },
  add: { paddingHorizontal: 12, paddingVertical: 9, borderStyle: 'dashed', borderColor: colors.brass },
  addFull: { borderColor: colors.border, opacity: 0.6 },
  pressed: { backgroundColor: colors.tint },
  composer: { paddingLeft: 12, paddingRight: 8, gap: 6, borderColor: colors.primary },
  composerInvalid: { borderColor: colors.danger, borderWidth: 2, backgroundColor: colors.dangerTint },
  counter: { color: colors.muted, fontSize: typeScale.fine, fontVariant: ['tabular-nums'] },
  counterFull: { color: colors.danger, fontWeight: '700' },
  // The chip's border shows focus, so web's default outline is dropped.
  input: { minWidth: 110, fontSize: typeScale.input, color: colors.text, paddingVertical: 6, outlineWidth: 0 },
  note: { color: colors.muted, fontSize: typeScale.fine },
  error: { color: colors.danger, fontSize: typeScale.fine },
});
