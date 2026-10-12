import { Image, Pressable, StyleSheet, Text, View } from 'react-native';

import { colors } from './theme';

type Props = {
  title: string;
  authors: string[];
  coverUrl: string | null;
  meta?: string | null;
  badge?: string | null;
  onPress?: () => void;
};

export function BookRow({ title, authors, coverUrl, meta, badge, onPress }: Props) {
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [styles.row, pressed && { opacity: 0.7 }]}>
      {coverUrl ? (
        <Image source={{ uri: coverUrl }} style={styles.cover} />
      ) : (
        <View style={[styles.cover, styles.placeholder]}>
          <Text style={styles.placeholderText}>{title.slice(0, 1)}</Text>
        </View>
      )}
      <View style={styles.text}>
        <Text style={styles.title} numberOfLines={2}>
          {title}
        </Text>
        {authors.length > 0 && (
          <Text style={styles.authors} numberOfLines={1}>
            {authors.join(', ')}
          </Text>
        )}
        {meta ? <Text style={styles.meta} numberOfLines={2}>{meta}</Text> : null}
        {badge ? <Text style={styles.badge}>{badge}</Text> : null}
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
  cover: { width: 52, height: 78, borderRadius: 4, backgroundColor: colors.border },
  placeholder: { alignItems: 'center', justifyContent: 'center' },
  placeholderText: { fontSize: 22, fontWeight: '700', color: colors.muted },
  text: { flex: 1, gap: 2 },
  title: { fontSize: 16, fontWeight: '600', color: colors.text },
  authors: { fontSize: 14, color: colors.muted },
  meta: { fontSize: 13, color: colors.muted },
  badge: {
    alignSelf: 'flex-start',
    marginTop: 4,
    fontSize: 12,
    fontWeight: '600',
    color: colors.primary,
    backgroundColor: '#F3E6DE',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 6,
    overflow: 'hidden',
  },
});
