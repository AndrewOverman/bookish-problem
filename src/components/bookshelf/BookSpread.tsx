import { LinearGradient } from 'expo-linear-gradient';
import type { ReactNode } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';

import { colors } from '../theme';

type Props = {
  /** Cover cloth, shown as the boards around the pages. */
  cloth: string;
  left: ReactNode;
  right: ReactNode;
};

/**
 * An open book lying flat: two pages side by side inside the cover boards, with a shadow
 * where they dip into the spine. Each page scrolls on its own.
 */
export function BookSpread({ cloth, left, right }: Props) {
  return (
    <View style={[styles.boards, { backgroundColor: cloth }]} testID="book-spread">
      {/* Page edges peeking out under the pages, like a thick book seen from above. */}
      <View style={styles.edges} />
      <View style={styles.pages}>
        <Page side="left">{left}</Page>
        <Page side="right">{right}</Page>
      </View>
    </View>
  );
}

function Page({ side, children }: { side: 'left' | 'right'; children: ReactNode }) {
  const toSpine = side === 'left';
  return (
    <View style={[styles.page, toSpine ? styles.leftPage : styles.rightPage]} testID={`book-page-${side}`}>
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
      >
        {children}
      </ScrollView>
      {/* The page curves down into the gutter. */}
      <LinearGradient
        pointerEvents="none"
        colors={['rgba(0,0,0,0)', 'rgba(0,0,0,0.14)']}
        start={{ x: toSpine ? 0 : 1, y: 0 }}
        end={{ x: toSpine ? 1 : 0, y: 0 }}
        style={[styles.gutter, toSpine ? { right: 0 } : { left: 0 }]}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  boards: { flex: 1, borderRadius: 8, padding: 12 },
  edges: {
    position: 'absolute',
    left: 14,
    right: 14,
    top: 15,
    bottom: 8,
    borderRadius: 3,
    backgroundColor: colors.tint,
    borderBottomWidth: 2,
    borderBottomColor: colors.border,
  },
  pages: { flex: 1, flexDirection: 'row', marginBottom: 4 },
  page: { flex: 1, backgroundColor: colors.page, overflow: 'hidden' },
  leftPage: { borderTopLeftRadius: 4, borderBottomLeftRadius: 4, borderRightWidth: 1, borderRightColor: colors.border },
  rightPage: { borderTopRightRadius: 4, borderBottomRightRadius: 4 },
  scroll: { flex: 1 },
  // Grows to the page's height so the title page can keep its imprint at the foot.
  content: { flexGrow: 1, paddingHorizontal: 40, paddingVertical: 40, gap: 24 },
  gutter: { position: 'absolute', top: 0, bottom: 0, width: 36 },
});
