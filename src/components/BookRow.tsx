import { Image, Pressable, StyleSheet, Text, View, type PressableStateCallbackType } from 'react-native';

import { displayCoverUrl } from '../lib/imageUrls';
import { colors, typeScale } from './theme';

type Props = {
  title: string;
  authors: string[];
  coverUrl: string | null;
  meta?: string | null;
  badge?: string | null;
  /** A note that you already have it, like "In your library". */
  owned?: string | null;
  onPress?: () => void;
  /** `row` is a full-width list row (phones); `card` is a bordered tile for the wide-screen grid. */
  variant?: 'row' | 'card';
};

/** react-native-web adds `hovered` to the Pressable state. */
type PressState = PressableStateCallbackType & { hovered?: boolean };

export function BookRow({ title, authors, coverUrl, meta, badge, owned, onPress, variant = 'row' }: Props) {
  const cover = displayCoverUrl(coverUrl);
  const card = variant === 'card';
  return (
    <Pressable
      onPress={onPress}
      disabled={!onPress}
      style={({ pressed, hovered }: PressState) => [
        card ? styles.card : styles.row,
        card && hovered && onPress && styles.cardHovered,
        pressed && { opacity: 0.7 },
      ]}
    >
      {cover ? (
        <Image source={{ uri: cover }} style={[styles.cover, card && styles.cardCover]} />
      ) : (
        <View style={[styles.cover, card && styles.cardCover, styles.placeholder]}>
          <Text style={styles.placeholderText}>{title.slice(0, 1)}</Text>
        </View>
      )}
      <View style={styles.text}>
        <Text style={[styles.title, card && styles.cardTitle]} numberOfLines={2}>
          {title}
        </Text>
        {authors.length > 0 && (
          <Text style={styles.authors} numberOfLines={1}>
            {authors.join(', ')}
          </Text>
        )}
        {meta ? <Text style={styles.meta} numberOfLines={2}>{meta}</Text> : null}
        {badge || owned ? (
          <View style={styles.badges}>
            {badge ? <Text style={styles.badge}>{badge}</Text> : null}
            {owned ? (
              <Text style={[styles.badge, styles.owned]} testID="owned-mark">
                {owned}
              </Text>
            ) : null}
          </View>
        ) : null}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    gap: 12,
    padding: 12,
    backgroundColor: colors.surface,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  card: {
    flex: 1,
    flexDirection: 'row',
    gap: 16,
    padding: 14,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 12,
  },
  cardHovered: {
    borderColor: colors.muted,
    shadowColor: colors.ink,
    shadowOpacity: 0.08,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
  },
  cover: { width: 52, height: 78, borderRadius: 4, backgroundColor: colors.border },
  cardCover: { width: 72, height: 108 },
  placeholder: { alignItems: 'center', justifyContent: 'center' },
  placeholderText: { fontSize: typeScale.section, fontWeight: '700', color: colors.muted },
  text: { flex: 1, gap: 2 },
  title: { fontSize: typeScale.item, fontWeight: '600', color: colors.text },
  cardTitle: { fontSize: typeScale.item, lineHeight: 22, marginBottom: 2 },
  authors: { fontSize: typeScale.body, color: colors.muted },
  meta: { fontSize: typeScale.fine, color: colors.muted },
  badges: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 4 },
  owned: { color: colors.success, backgroundColor: colors.successTint },
  badge: {
    alignSelf: 'flex-start',
    fontSize: typeScale.fine,
    fontWeight: '600',
    color: colors.primary,
    backgroundColor: colors.primaryTint,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 6,
    overflow: 'hidden',
  },
});
