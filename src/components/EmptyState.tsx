import Ionicons from '@expo/vector-icons/Ionicons';
import type { ComponentProps } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { colors } from './theme';

type Props = { icon: ComponentProps<typeof Ionicons>['name']; title: string; text?: string | null };

/** A centered icon and message for lists with nothing to show yet. */
export function EmptyState({ icon, title, text }: Props) {
  return (
    <View style={styles.wrap}>
      <View style={styles.badge}>
        <Ionicons name={icon} size={28} color={colors.primary} />
      </View>
      <Text style={styles.title}>{title}</Text>
      {text ? <Text style={styles.text}>{text}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { alignItems: 'center', gap: 8, paddingHorizontal: 24, paddingVertical: 48, alignSelf: 'center', maxWidth: 420 },
  badge: {
    width: 64,
    height: 64,
    borderRadius: 32,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#F3E6DE',
    marginBottom: 8,
  },
  title: { fontSize: 17, fontWeight: '600', color: colors.text, textAlign: 'center' },
  text: { fontSize: 15, lineHeight: 21, color: colors.muted, textAlign: 'center' },
});
