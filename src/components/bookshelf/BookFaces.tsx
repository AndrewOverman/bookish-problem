import Ionicons from '@expo/vector-icons/Ionicons';
import { useState } from 'react';
import { Image, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';

import type { Book } from '../../lib/types';
import { bookLook, spineAuthor } from './bookLook';

type FaceProps = {
  book: Book;
  width: number;
  height: number;
  /** Shows a small green checkmark: the collector has read this copy to the end. */
  finished?: boolean;
  style?: StyleProp<ViewStyle>;
};

export const FINISHED_GREEN = '#2E7D32';

/** A small green circled checkmark, sized to the book it sits on. */
function FinishedBadge({ size, style }: { size: number; style: StyleProp<ViewStyle> }) {
  return (
    <View
      testID="finished-badge"
      accessibilityLabel="Finished"
      style={[styles.badge, { width: size, height: size, borderRadius: size / 2 }, style]}
    >
      <Ionicons name="checkmark" size={Math.round(size * 0.72)} color="#FFFFFF" />
    </View>
  );
}

/** A book seen side-on: cloth spine with the title running top to bottom. */
export function SpineFace({ book, width, height, finished, style }: FaceProps) {
  const { cloth, foil } = bookLook(book);
  const badgeSize = spineBadgeSize(width);
  // Two lines of title have to fit across the spine's width.
  const fontSize = Math.max(9, Math.min(13, (width - 6) / 2.4));
  return (
    <View style={[styles.spine, { width, height, backgroundColor: cloth }, style]}>
      <View style={[styles.band, { top: 10, backgroundColor: foil }]} />
      <View style={[styles.band, { bottom: 10, backgroundColor: foil }]} />
      {/* Lay the text out as if the spine were horizontal, then turn it upright. */}
      <View
        style={[
          styles.spineText,
          { width: height, height: width, left: (width - height) / 2, top: (height - width) / 2 },
          // The title starts below the checkmark. Before turning, the left edge is the spine's top.
          finished && { paddingLeft: 14 + badgeSize + 6 },
        ]}
      >
        <Text numberOfLines={2} style={[styles.spineTitle, { color: foil, fontSize, lineHeight: Math.round(fontSize * 1.15) }]}>
          {book.title}
        </Text>
        <Text numberOfLines={1} style={[styles.spineAuthor, { color: foil, fontSize: Math.max(8, fontSize - 2) }]}>
          {spineAuthor(book)}
        </Text>
      </View>
      {finished ? (
        // Just under the top band, where the title doesn't reach.
        <FinishedBadge size={badgeSize} style={{ top: 14, left: (width - badgeSize) / 2 }} />
      ) : null}
    </View>
  );
}

const spineBadgeSize = (width: number) => Math.max(10, Math.min(18, width - 8));
const coverBadgeSize = (width: number) => Math.max(14, Math.min(28, Math.round(width * 0.18)));

/** The front of a book: its cover image, or a cloth cover with the title when there isn't one. */
export function CoverFace({ book, width, height, finished, style }: FaceProps) {
  const { cloth, foil } = bookLook(book);
  const inset = width < 64 ? 3 : 6;
  const badge = finished ? <FinishedBadge size={coverBadgeSize(width)} style={{ top: inset, right: inset }} /> : null;
  // A cover that fails to load (missing, or offline) falls back to the cloth cover.
  const [failed, setFailed] = useState<string | null>(null);
  if (book.cover_url && failed !== book.cover_url) {
    const uri = book.cover_url;
    return (
      <View style={[styles.cover, { width, height, backgroundColor: cloth }, style]}>
        <Image source={{ uri }} onError={() => setFailed(uri)} style={StyleSheet.absoluteFill} resizeMode="cover" />
        <View style={styles.hinge} />
        {badge}
      </View>
    );
  }
  // Thumbnails are too small to letter; the title sits beside them anyway.
  if (width < 64) {
    return (
      <View style={[styles.cover, styles.thumbCover, { width, height, backgroundColor: cloth }, style]}>
        <View style={[styles.frame, { borderColor: foil }]} />
        <View style={styles.hinge} />
        {badge}
      </View>
    );
  }
  const big = width > 160;
  const titleSize = Math.min(big ? 26 : 13, width / 9);
  return (
    <View style={[styles.cover, styles.plainCover, { width, height, backgroundColor: cloth }, style]}>
      <View style={[styles.frame, { borderColor: foil }]}>
        <Text numberOfLines={5} style={[styles.coverTitle, { color: foil, fontSize: titleSize }]}>
          {book.title}
        </Text>
        {book.authors[0] ? (
          <Text numberOfLines={2} style={[styles.coverAuthor, { color: foil, fontSize: big ? 16 : 10 }]}>
            {book.authors[0]}
          </Text>
        ) : null}
      </View>
      <View style={styles.hinge} />
      {badge}
    </View>
  );
}

const styles = StyleSheet.create({
  spine: {
    borderTopLeftRadius: 3,
    borderTopRightRadius: 3,
    borderBottomLeftRadius: 2,
    borderBottomRightRadius: 2,
    overflow: 'hidden',
    borderLeftWidth: 1,
    borderRightWidth: 1,
    borderLeftColor: 'rgba(255,255,255,0.18)',
    borderRightColor: 'rgba(0,0,0,0.25)',
  },
  band: { position: 'absolute', left: 3, right: 3, height: 2, opacity: 0.7 },
  spineText: {
    position: 'absolute',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 20,
    transform: [{ rotate: '90deg' }],
  },
  spineTitle: { flex: 1, fontWeight: '700', letterSpacing: 0.3 },
  spineAuthor: { fontWeight: '500', opacity: 0.85 },
  cover: { borderRadius: 3, overflow: 'hidden' },
  plainCover: { padding: 8 },
  thumbCover: { padding: 5 },
  frame: { flex: 1, borderWidth: 1, borderRadius: 2, padding: 8, justifyContent: 'space-between', opacity: 0.95 },
  coverTitle: { fontWeight: '700' },
  coverAuthor: { fontWeight: '500' },
  // A darker strip down the left edge where the cover meets the spine.
  hinge: { position: 'absolute', left: 0, top: 0, bottom: 0, width: 4, backgroundColor: 'rgba(0,0,0,0.18)' },
  // A white ring keeps the badge readable on dark and green covers alike.
  badge: {
    position: 'absolute',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: FINISHED_GREEN,
    borderWidth: 1.5,
    borderColor: '#FFFFFF',
  },
});
