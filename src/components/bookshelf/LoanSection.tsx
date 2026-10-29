import Ionicons from '@expo/vector-icons/Ionicons';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { friendlyError } from '../../lib/errors';
import { listFriendships } from '../../lib/friends';
import { getLoan, lendBook, MAX_BORROWER_LENGTH, returnBook, type Loan } from '../../lib/loans';
import { parseFinishDate } from '../../lib/stats';
import type { UserBook } from '../../lib/types';
import { colors, radius, typeScale, ui } from '../theme';

const MAX_SUGGESTIONS = 4;

function today(now = new Date()): string {
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

type Props = {
  item: UserBook;
  editable: boolean;
  onChanged: () => Promise<void>;
};

/**
 * Who a copy is lent to and since when. Only the collector sees the name; friends see
 * just that the book is out.
 */
export function LoanSection({ item, editable, onChanged }: Props) {
  const onLoan = !!item.on_loan;
  const [fetched, setLoan] = useState<Loan | null>(null);
  // A loan fetched earlier is stale once the book is back.
  const loan = onLoan ? fetched : null;
  const [editing, setEditing] = useState(false);
  const [borrower, setBorrower] = useState('');
  const [lentOn, setLentOn] = useState('');
  const [friendNames, setFriendNames] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // The name is only fetched for the collector's own copy, and only when it's out.
  useEffect(() => {
    if (!editable || !onLoan) return;
    let live = true;
    getLoan(item.id)
      .then((l) => live && setLoan(l))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [editable, onLoan, item.id]);

  // Friends' names are offered as suggestions once the form is open; any name can be typed.
  useEffect(() => {
    if (!editing) return;
    let live = true;
    listFriendships(item.user_id)
      .then(
        (rows) =>
          live &&
          setFriendNames(
            rows.filter((r) => r.status === 'accepted').map((r) => r.friend.display_name || r.friend.username),
          ),
      )
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [editing, item.user_id]);

  if (item.shelf !== 'library') return null;
  if (!editable && !onLoan) return null;

  const open = () => {
    setBorrower(loan?.borrower ?? '');
    setLentOn(loan?.lent_on ?? today());
    setError(null);
    setEditing(true);
  };

  async function run(fn: () => Promise<void>) {
    setBusy(true);
    setError(null);
    try {
      await fn();
      await onChanged();
    } catch (e) {
      setError(friendlyError(e));
    } finally {
      setBusy(false);
    }
  }

  const name = borrower.trim();
  const date = parseFinishDate(lentOn);
  const valid = name.length > 0 && name.length <= MAX_BORROWER_LENGTH && typeof date === 'string';

  const save = () => {
    if (!valid) return;
    const next = { borrower: name, lent_on: date as string };
    run(async () => {
      await lendBook(item.id, next, onLoan);
      setLoan({ user_book_id: item.id, ...next });
      setEditing(false);
    });
  };

  const markReturned = () =>
    run(async () => {
      await returnBook(item.id);
      setLoan(null);
    });

  const typed = name.toLowerCase();
  const suggestions = friendNames
    .filter((n) => n.toLowerCase() !== typed && (!typed || n.toLowerCase().includes(typed)))
    .slice(0, MAX_SUGGESTIONS);

  return (
    <View style={styles.section} testID="loan-section">
      <Text style={styles.label}>Loan</Text>

      {!editable ? (
        <View style={styles.status}>
          <Ionicons name="arrow-redo" size={18} color={colors.stamp} />
          <Text style={ui.body}>On loan</Text>
        </View>
      ) : editing ? (
        <View style={styles.form}>
          <TextInput
            style={ui.input}
            value={borrower}
            onChangeText={setBorrower}
            onSubmitEditing={save}
            editable={!busy}
            autoFocus
            placeholder="Who has it?"
            placeholderTextColor={colors.muted}
            accessibilityLabel="Lent to"
            maxLength={MAX_BORROWER_LENGTH}
          />
          {suggestions.length > 0 ? (
            <View style={styles.chips}>
              {suggestions.map((n) => (
                <Pressable key={n} onPress={() => setBorrower(n)} style={styles.chip} accessibilityRole="button">
                  <Text style={ui.body}>{n}</Text>
                </Pressable>
              ))}
            </View>
          ) : null}
          <View style={styles.dateRow}>
            <Text style={styles.muted}>Lent on</Text>
            <TextInput
              style={[ui.input, styles.dateInput, lentOn.trim() !== '' && typeof date !== 'string' && { borderColor: colors.danger }]}
              value={lentOn}
              onChangeText={setLentOn}
              onSubmitEditing={save}
              editable={!busy}
              placeholder="YYYY-MM-DD"
              placeholderTextColor={colors.muted}
              accessibilityLabel="Lent on"
              keyboardType="numbers-and-punctuation"
              maxLength={10}
            />
          </View>
          {lentOn.trim() !== '' && typeof date !== 'string' ? (
            <Text style={styles.error}>Use a past date like 2024-06-30</Text>
          ) : null}
          <View style={styles.actions}>
            <Pressable
              accessibilityRole="button"
              disabled={!valid || busy}
              onPress={save}
              style={[styles.button, (!valid || busy) && styles.disabled]}
            >
              <Text style={styles.buttonText}>{onLoan ? 'Save' : 'Lend'}</Text>
            </Pressable>
            <Pressable accessibilityRole="button" disabled={busy} onPress={() => setEditing(false)}>
              <Text style={styles.link}>Cancel</Text>
            </Pressable>
          </View>
        </View>
      ) : onLoan ? (
        <>
          <View style={styles.status}>
            <Ionicons name="arrow-redo" size={18} color={colors.stamp} />
            <Text style={[ui.body, styles.flex]}>
              {loan ? (
                <>
                  Lent to <Text style={styles.strong}>{loan.borrower}</Text>
                  <Text style={styles.muted}> since {loan.lent_on}</Text>
                </>
              ) : (
                'On loan'
              )}
            </Text>
          </View>
          <View style={styles.actions}>
            <Pressable
              accessibilityRole="button"
              disabled={busy}
              onPress={markReturned}
              style={({ pressed }) => [styles.button, (pressed || busy) && styles.disabled]}
            >
              <Ionicons name="return-down-back" size={18} color={colors.primaryText} />
              <Text style={styles.buttonText}>Mark returned</Text>
            </Pressable>
            <Pressable accessibilityRole="button" disabled={busy} onPress={open}>
              <Text style={styles.link}>Edit</Text>
            </Pressable>
          </View>
        </>
      ) : (
        <Pressable
          accessibilityRole="button"
          disabled={busy}
          onPress={open}
          style={({ pressed }) => [styles.outline, pressed && styles.disabled]}
        >
          <Ionicons name="arrow-redo-outline" size={18} color={colors.primary} />
          <Text style={styles.outlineText}>Lend this book</Text>
        </Pressable>
      )}

      {error ? <Text style={styles.error}>{error}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  section: { gap: 8 },
  label: { fontSize: typeScale.body, fontWeight: '600', color: colors.text },
  status: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  flex: { flex: 1 },
  strong: { fontWeight: '700' },
  muted: { color: colors.muted },
  form: { gap: 10 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.round,
    paddingHorizontal: 12,
    paddingVertical: 6,
    backgroundColor: colors.surface,
  },
  dateRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  dateInput: { width: 140, paddingVertical: 6 },
  actions: { flexDirection: 'row', alignItems: 'center', gap: 16 },
  button: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderRadius: radius.small,
    paddingVertical: 10,
    paddingHorizontal: 16,
    // The green of every other button; stamp blue stays for the on-loan badge and note.
    backgroundColor: colors.primary,
  },
  buttonText: { color: colors.primaryText, fontWeight: '700', fontSize: typeScale.body },
  disabled: { opacity: 0.6 },
  outline: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 8,
    borderRadius: radius.small,
    borderWidth: 1.5,
    borderColor: colors.primary,
    paddingVertical: 10,
    paddingHorizontal: 14,
  },
  outlineText: { color: colors.primary, fontWeight: '700', fontSize: typeScale.body },
  link: { color: colors.primary, fontWeight: '600', fontSize: typeScale.body },
  error: { color: colors.danger, fontSize: typeScale.fine },
});
