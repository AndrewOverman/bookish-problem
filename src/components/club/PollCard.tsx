import Ionicons from '@expo/vector-icons/Ionicons';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { isPollOpen, pollClosingLabel, tallyPoll, type ClubBook, type Poll } from '../../lib/clubs';
import { friendlyError } from '../../lib/errors';
import { colors, radius, typeScale, ui } from '../theme';
import { Cover } from './BookPicker';

type Props = {
  poll: Poll;
  userId: string;
  isOwner: boolean;
  onVote: (optionId: string) => Promise<void>;
  /** Owner only: makes the winning book the club's book. */
  onUseWinner: (book: ClubBook) => void;
  onEnd: () => void;
  onDelete: () => void;
};

/** A poll: tap a book to vote (or change your vote) while it's open; the winner shows once it closes. */
export function PollCard({ poll, userId, isOwner, onVote, onUseWinner, onEnd, onDelete }: Props) {
  const open = isPollOpen(poll);
  const { counts, total, leaders } = tallyPoll(poll);
  const mine = poll.votes.find((v) => v.user_id === userId)?.option_id;
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const winner = !open && leaders.length === 1 ? poll.options.find((o) => o.id === leaders[0]) : undefined;

  const vote = async (optionId: string) => {
    setBusy(optionId);
    setError(null);
    try {
      await onVote(optionId);
    } catch (e) {
      setError(friendlyError(e));
    } finally {
      setBusy(null);
    }
  };

  return (
    <View style={[ui.card, styles.card]} testID={`poll-${poll.id}`}>
      <View style={styles.header}>
        <Text style={styles.question}>{poll.question}</Text>
        <View style={[styles.state, open ? styles.stateOpen : styles.stateClosed]}>
          <Text style={[styles.stateText, open && { color: colors.primary }]}>{pollClosingLabel(poll)}</Text>
        </View>
      </View>
      <Text style={styles.meta}>
        {total === 1 ? '1 vote' : `${total} votes`}
        {open ? (mine ? '. Tap another book to change your vote.' : '. Tap a book to vote.') : ''}
      </Text>

      {poll.options.map((option) => {
        const count = counts[option.id] ?? 0;
        const share = total ? count / total : 0;
        const chosen = mine === option.id;
        const won = !open && leaders.includes(option.id);
        return (
          <Pressable
            key={option.id}
            onPress={() => vote(option.id)}
            disabled={!open || busy !== null || chosen}
            accessibilityRole={open ? 'radio' : undefined}
            accessibilityState={{ selected: chosen, disabled: !open }}
            accessibilityLabel={`${option.title}, ${count} ${count === 1 ? 'vote' : 'votes'}${chosen ? ', your vote' : ''}${won ? ', winner' : ''}`}
            style={({ pressed }) => [styles.option, chosen && styles.optionChosen, pressed && open && styles.pressed]}
          >
            {/* How much of the vote this book has, filling the row from the left. */}
            <View style={[styles.bar, { width: `${Math.round(share * 100)}%` }, won && styles.barWon]} />
            <Cover url={option.cover_url} title={option.title} />
            <View style={styles.text}>
              <Text style={styles.title} numberOfLines={2}>
                {option.title}
              </Text>
              {option.authors.length ? (
                <Text style={styles.authors} numberOfLines={1}>
                  {option.authors.join(', ')}
                </Text>
              ) : null}
              {won ? <Text style={styles.winner}>{leaders.length > 1 ? 'Tied' : 'Winner'}</Text> : null}
            </View>
            <View style={styles.tally}>
              {chosen ? <Ionicons name="checkmark-circle" size={20} color={colors.primary} /> : null}
              <Text style={styles.count}>{count}</Text>
            </View>
          </Pressable>
        );
      })}
      {error ? <Text style={styles.error}>{error}</Text> : null}

      {isOwner ? (
        <View style={styles.actions}>
          {winner ? (
            <Pressable onPress={() => onUseWinner(winner)} accessibilityRole="button" style={styles.action}>
              <Ionicons name="book-outline" size={16} color={colors.primary} />
              <Text style={styles.actionText}>Read {winner.title} next</Text>
            </Pressable>
          ) : null}
          {open ? (
            <Pressable onPress={onEnd} accessibilityRole="button" style={styles.action}>
              <Text style={styles.actionText}>End poll now</Text>
            </Pressable>
          ) : null}
          <Pressable onPress={onDelete} accessibilityRole="button" style={styles.action}>
            <Text style={[styles.actionText, { color: colors.danger }]}>Delete poll</Text>
          </Pressable>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { gap: 10, padding: 16 },
  header: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  question: { flex: 1, fontSize: typeScale.item, fontWeight: '700', color: colors.text },
  state: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: radius.round },
  stateOpen: { backgroundColor: colors.tint },
  stateClosed: { backgroundColor: colors.border },
  stateText: { fontSize: typeScale.fine, fontWeight: '700', color: colors.muted },
  meta: { fontSize: typeScale.fine, color: colors.muted },
  option: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 8,
    borderRadius: radius.small,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    overflow: 'hidden',
  },
  optionChosen: { borderColor: colors.primary, borderWidth: 1.5 },
  pressed: { opacity: 0.7 },
  bar: { position: 'absolute', left: 0, top: 0, bottom: 0, backgroundColor: colors.tint },
  barWon: { backgroundColor: colors.giltTint },
  text: { flex: 1, gap: 2 },
  title: { fontSize: typeScale.body, fontWeight: '600', color: colors.text },
  authors: { fontSize: typeScale.fine, color: colors.muted },
  winner: { fontSize: typeScale.fine, fontWeight: '700', color: colors.primary },
  tally: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  count: { fontSize: typeScale.item, fontWeight: '700', color: colors.text, minWidth: 18, textAlign: 'right' },
  error: { color: colors.danger, fontSize: typeScale.body },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 16, paddingTop: 4 },
  action: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 4 },
  actionText: { color: colors.primary, fontWeight: '600', fontSize: typeScale.body },
});
