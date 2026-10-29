import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { friendName, type FriendCopy } from '../../lib/friendCopies';
import { ratingLabel, statusLabel } from '../../lib/statuses';
import type { Book } from '../../lib/types';
import { Avatar } from '../Avatar';
import { colors, typeScale, ui } from '../theme';

type Props = {
  book: Book;
  /** Null while loading. */
  copies: FriendCopy[] | null;
  error: string | null;
};

/** Which friends have this book, in any edition, and how far they've got with it. */
export function FriendsWithBook({ book, copies, error }: Props) {
  if (error) return <Text style={{ color: colors.danger }}>{error}</Text>;
  if (!copies) return null;
  if (copies.length === 0) {
    return (
      <View style={styles.empty}>
        <Text style={styles.muted}>None of your friends have this book yet.</Text>
        <Pressable onPress={() => router.push('/friends')} accessibilityRole="link" style={styles.linkPress}>
          <Text style={styles.link}>Find friends</Text>
        </Pressable>
      </View>
    );
  }
  return (
    <View testID="friends-with-book">
      {copies.map(({ copy, friend }) => {
        const name = friendName(friend);
        const status = copy.shelf === 'wishlist' ? 'On their wishlist' : statusLabel(copy);
        const otherEdition = book.isbn13 && copy.books.isbn13 !== book.isbn13;
        return (
          <Pressable
            key={copy.id}
            onPress={() => router.push({ pathname: '/shelf/[id]', params: { id: copy.id } })}
            accessibilityRole="button"
            accessibilityLabel={`${name}: ${status}${copy.shelf === 'library' ? `, ${ratingLabel(copy.rating)}` : ''}`}
            style={({ pressed }) => [ui.row, styles.row, pressed && { opacity: 0.7 }]}
          >
            <Avatar url={friend.avatar_url} name={name} size={40} />
            <View style={styles.text}>
              <Text style={styles.name} numberOfLines={1}>
                {name}
              </Text>
              <Text style={styles.muted}>
                {status}
                {copy.on_loan ? ', on loan' : ''}
              </Text>
              {otherEdition ? (
                <Text style={styles.fine}>Another edition{copy.books.format ? `: ${copy.books.format}` : ''}</Text>
              ) : null}
            </View>
            {copy.shelf === 'library' && copy.rating ? (
              <View style={styles.stars}>
                {[1, 2, 3, 4, 5].map((n) => (
                  <Ionicons key={n} name={n <= copy.rating! ? 'star' : 'star-outline'} size={14} color={colors.primary} />
                ))}
              </View>
            ) : null}
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 64 },
  text: { flex: 1, gap: 2 },
  name: { fontSize: typeScale.item, fontWeight: '600', color: colors.text },
  muted: { fontSize: typeScale.body, color: colors.muted },
  fine: { fontSize: typeScale.fine, color: colors.muted },
  stars: { flexDirection: 'row', gap: 1 },
  empty: { gap: 4 },
  linkPress: { alignSelf: 'flex-start', minHeight: 44, justifyContent: 'center' },
  link: { color: colors.primary, fontWeight: '600', fontSize: typeScale.body },
});
