import type { ReactNode } from 'react';
import { KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';

import { colors, radius, typeScale } from './theme';

// From this width the sheet becomes a centred dialog instead of rising from the bottom.
const WIDE = 600;

type Props = {
  visible: boolean;
  title: string;
  onClose: () => void;
  children: ReactNode;
  /** Pinned under the scrolling content, e.g. the sheet's main button. */
  footer?: ReactNode;
};

/** A bottom sheet on phones and a centred dialog on wide screens. Tapping outside closes it. */
export function Sheet({ visible, title, onClose, children, footer }: Props) {
  const wide = useWindowDimensions().width >= WIDE;
  return (
    <Modal visible={visible} transparent animationType={wide ? 'fade' : 'slide'} onRequestClose={onClose}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={[styles.backdrop, wide && styles.backdropWide]}
      >
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityRole="button" accessibilityLabel="Close" />
        <View style={[styles.sheet, wide && styles.sheetWide]} accessibilityViewIsModal>
          {wide ? null : <View style={styles.grabber} />}
          <View style={styles.header}>
            <Text style={styles.title} accessibilityRole="header">
              {title}
            </Text>
            <Pressable onPress={onClose} accessibilityRole="button" accessibilityLabel="Cancel" hitSlop={10}>
              <Text style={styles.cancel}>Cancel</Text>
            </Pressable>
          </View>
          <ScrollView style={styles.body} contentContainerStyle={styles.bodyContent} keyboardShouldPersistTaps="handled">
            {children}
          </ScrollView>
          {footer}
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, justifyContent: 'flex-end', backgroundColor: colors.scrim },
  backdropWide: { justifyContent: 'center', alignItems: 'center', padding: 24 },
  sheet: {
    backgroundColor: colors.background,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    paddingHorizontal: 20,
    paddingTop: 8,
    paddingBottom: 32,
    gap: 16,
    maxHeight: '90%',
  },
  sheetWide: { width: '100%', maxWidth: 520, borderRadius: radius.card, paddingTop: 20, paddingBottom: 20, maxHeight: '85%' },
  grabber: { alignSelf: 'center', width: 40, height: 5, borderRadius: 3, backgroundColor: colors.border },
  header: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  title: { flex: 1, fontSize: typeScale.section, fontWeight: '700', color: colors.text },
  cancel: { color: colors.primary, fontSize: typeScale.item, fontWeight: '600' },
  body: { flexGrow: 0, flexShrink: 1 },
  bodyContent: { gap: 16 },
});
