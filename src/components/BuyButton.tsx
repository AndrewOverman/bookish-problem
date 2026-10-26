import Ionicons from '@expo/vector-icons/Ionicons';
import * as Linking from 'expo-linking';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { buyUrl, STORE_NAMES, useBuyStore } from '../lib/buyLinks';
import type { Edition } from '../lib/types';
import { colors, radius, typeScale } from './theme';

/**
 * "Buy on Bookshop.org" for a book someone wants but doesn't own yet, with the commission
 * disclosure US rules ask for. Hidden when switched off in Settings or with no store set up.
 */
export function BuyButton({ edition }: { edition: Pick<Edition, 'isbn13' | 'isbn10'> }) {
  const { choice } = useBuyStore();
  if (choice === 'off') return null;
  const url = buyUrl(edition, choice);
  if (!url) return null;
  return (
    <View style={styles.wrap}>
      <Pressable
        onPress={() => Linking.openURL(url)}
        accessibilityRole="link"
        accessibilityHint="Opens the shop in your browser"
        style={({ pressed }) => [styles.button, pressed && { opacity: 0.7 }]}
        testID="buy-button"
      >
        <Ionicons name="bag-handle-outline" size={18} color={colors.primary} />
        <Text style={styles.label}>Buy on {STORE_NAMES[choice]}</Text>
        <Ionicons name="open-outline" size={14} color={colors.muted} />
      </Pressable>
      <Text style={styles.disclosure}>We may earn a commission when you buy through this link.</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 4, alignItems: 'flex-start' },
  button: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: radius.small,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  label: { fontSize: typeScale.body, fontWeight: '600', color: colors.primary },
  disclosure: { fontSize: typeScale.fine, color: colors.muted },
});
