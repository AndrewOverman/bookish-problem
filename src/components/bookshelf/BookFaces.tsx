import Ionicons from '@expo/vector-icons/Ionicons';
import { useState } from 'react';
import { Image, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';

import { displayCoverUrl } from '../../lib/imageUrls';
import { useSpineTheme } from '../../lib/spineTheme';
import type { Book } from '../../lib/types';
import { bookLook, spineAuthor, type SpineTheme } from './bookLook';

type FaceProps = {
  book: Book;
  width: number;
  height: number;
  /** Shows a small green checkmark: the collector has read this copy to the end. */
  finished?: boolean;
  /** Shows a small blue arrow: the collector has lent this copy to someone. */
  onLoan?: boolean;
  style?: StyleProp<ViewStyle>;
  /** Draws in these colours instead of the viewer's own (for previews in Settings). */
  theme?: SpineTheme;
};

export const FINISHED_GREEN = '#2E7D32';
export const LOAN_BLUE = '#1565C0';

const BADGE_GAP = 3;

/** A small circled icon, sized to the book it sits on. */
function Badge({ kind, size }: { kind: 'finished' | 'loan'; size: number }) {
  const finished = kind === 'finished';
  return (
    <View
      testID={finished ? 'finished-badge' : 'loan-badge'}
      accessibilityLabel={finished ? 'Finished' : 'On loan'}
      style={[
        styles.badge,
        { width: size, height: size, borderRadius: size / 2, backgroundColor: finished ? FINISHED_GREEN : LOAN_BLUE },
      ]}
    >
      <Ionicons
        name={finished ? 'checkmark' : 'arrow-redo'}
        size={Math.round(size * (finished ? 0.72 : 0.58))}
        color="#FFFFFF"
      />
    </View>
  );
}

/** The checkmark and loan badges a book shows, side by side (covers) or stacked (spines). */
function Badges({
  finished,
  onLoan,
  size,
  direction,
  style,
}: {
  finished?: boolean;
  onLoan?: boolean;
  size: number;
  direction: 'row' | 'column';
  style: StyleProp<ViewStyle>;
}) {
  if (!finished && !onLoan) return null;
  return (
    <View pointerEvents="none" style={[styles.badges, { flexDirection: direction, gap: BADGE_GAP }, style]}>
      {/* Read across a cover from the right edge, or down a spine from the top: the checkmark comes first. */}
      {direction === 'row' && onLoan ? <Badge kind="loan" size={size} /> : null}
      {finished ? <Badge kind="finished" size={size} /> : null}
      {direction === 'column' && onLoan ? <Badge kind="loan" size={size} /> : null}
    </View>
  );
}

/** A book seen side-on: cloth spine with the title running top to bottom. */
export function SpineFace({ book, width, height, finished, onLoan, style, theme }: FaceProps) {
  const viewer = useSpineTheme().theme;
  const { cloth, foil } = bookLook(book, theme ?? viewer);
  const badgeSize = spineBadgeSize(width);
  const badgeCount = Number(!!finished) + Number(!!onLoan);
  const badgesLength = badgeCount * badgeSize + Math.max(0, badgeCount - 1) * BADGE_GAP;
  // Two lines of title have to fit across the spine's width.
  const fontSize = Math.max(9, Math.min(13, (width - 6) / 2.4));
  const authorSize = Math.max(8, fontSize - 2);
  const author = spineAuthor(book);
  // Length along the spine left for text: the padding at both ends and the badges come off first.
  const room = height - 40 - (badgeCount > 0 ? badgesLength + 6 : 0);
  const showAuthor = !!author && spineFitsAuthor(book.title, author, fontSize, authorSize, room);
  return (
    <View style={[styles.spine, { width, height, backgroundColor: cloth }, style]}>
      <View style={[styles.band, { top: 10, backgroundColor: foil }]} />
      <View style={[styles.band, { bottom: 10, backgroundColor: foil }]} />
      {/* Lay the text out as if the spine were horizontal, then turn it upright. */}
      <View
        style={[
          styles.spineText,
          { width: height, height: width, left: (width - height) / 2, top: (height - width) / 2 },
          // The title starts below the badges. Before turning, the left edge is the spine's top.
          badgeCount > 0 && { paddingLeft: 14 + badgesLength + 6 },
        ]}
      >
        <Text numberOfLines={2} style={[styles.spineTitle, { color: foil, fontSize, lineHeight: Math.round(fontSize * 1.15) }]}>
          {book.title}
        </Text>
        {showAuthor ? (
          <Text numberOfLines={1} style={[styles.spineAuthor, { color: foil, fontSize: authorSize }]}>
            {author}
          </Text>
        ) : null}
      </View>
      {/* Just under the top band, where the title doesn't reach. */}
      <Badges
        finished={finished}
        onLoan={onLoan}
        size={badgeSize}
        direction="column"
        style={{ top: 14, left: (width - badgeSize) / 2 }}
      />
    </View>
  );
}

/**
 * Rough width of a run of text, a little on the generous side so a name that only just fits is
 * dropped rather than cut ("Muraka…"). Wide letters like m and w count for more, narrow ones for less.
 */
function textLength(text: string, fontSize: number, letterSpacing = 0) {
  let units = 0;
  for (const ch of text) {
    if (/[mwMW]/.test(ch)) units += 0.86;
    else if (/[iljtfr.,'’ ]/.test(ch)) units += 0.34;
    else if (/[A-Z]/.test(ch)) units += 0.7;
    else units += 0.58;
  }
  return units * fontSize * 1.06 + text.length * letterSpacing;
}

/** Matches styles.spineTitle's letterSpacing. */
const TITLE_SPACING = 0.3;

/**
 * Whether the author's surname fits on a spine beside the title. The title comes first: when both
 * don't fit, the author is left off rather than squeezed down to a letter or two ("G…").
 * The title gets two lines, but can't break inside its longest word.
 */
export function spineFitsAuthor(title: string, author: string, titleSize: number, authorSize: number, room: number) {
  const longestWord = Math.max(0, ...title.split(/\s+/).map((w) => textLength(w, titleSize, TITLE_SPACING)));
  const titleNeeds = Math.max(longestWord, textLength(title, titleSize, TITLE_SPACING) / 2);
  return titleNeeds + 10 + textLength(author, authorSize) <= room;
}

const spineBadgeSize = (width: number) => Math.max(10, Math.min(18, width - 8));
const coverBadgeSize = (width: number) => Math.max(14, Math.min(28, Math.round(width * 0.18)));

/** The front of a book: its cover image, or a cloth cover with the title when there isn't one. */
export function CoverFace({ book, width, height, finished, onLoan, style, theme }: FaceProps) {
  const viewer = useSpineTheme().theme;
  const { cloth, foil } = bookLook(book, theme ?? viewer);
  const inset = width < 64 ? 3 : 6;
  const badge = (
    <Badges
      finished={finished}
      onLoan={onLoan}
      size={coverBadgeSize(width)}
      direction="row"
      style={{ top: inset, right: inset }}
    />
  );
  // A cover that fails to load (missing, or offline) falls back to the cloth cover.
  const [failed, setFailed] = useState<string | null>(null);
  const uri = displayCoverUrl(book.cover_url);
  if (uri && failed !== uri) {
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
  // Keeps the lettered title clear of the badges in the top corner. The title already sits 16 in
  // from the edge (cover and frame padding); the badges reach inset + their width.
  const size = coverBadgeSize(width);
  const count = Number(!!finished) + Number(!!onLoan);
  const badgeReach = count ? inset + count * size + (count - 1) * BADGE_GAP + 4 : 0;
  const titleClearance = Math.max(0, badgeReach - 16);
  return (
    <View style={[styles.cover, styles.plainCover, { width, height, backgroundColor: cloth }, style]}>
      <View style={[styles.frame, { borderColor: foil }]}>
        <Text numberOfLines={5} style={[styles.coverTitle, { color: foil, fontSize: titleSize, paddingRight: titleClearance }]}>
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
  spineTitle: { flex: 1, fontWeight: '700', letterSpacing: TITLE_SPACING },
  spineAuthor: { fontWeight: '500', opacity: 0.85 },
  cover: { borderRadius: 3, overflow: 'hidden' },
  plainCover: { padding: 8 },
  thumbCover: { padding: 5 },
  frame: { flex: 1, borderWidth: 1, borderRadius: 2, padding: 8, justifyContent: 'space-between', opacity: 0.95 },
  coverTitle: { fontWeight: '700' },
  coverAuthor: { fontWeight: '500' },
  // A darker strip down the left edge where the cover meets the spine.
  hinge: { position: 'absolute', left: 0, top: 0, bottom: 0, width: 4, backgroundColor: 'rgba(0,0,0,0.18)' },
  badges: { position: 'absolute' },
  // A white ring keeps the badge readable on dark, green and blue covers alike.
  badge: {
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1.5,
    borderColor: '#FFFFFF',
  },
});
