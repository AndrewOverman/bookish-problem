import Ionicons from '@expo/vector-icons/Ionicons';
import type { ComponentProps } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Button } from './Button';
import { colors, radius, typeScale } from './theme';

export type EmptyAction = { label: string; onPress: () => void };

type Props = {
  icon: ComponentProps<typeof Ionicons>['name'];
  title: string;
  text?: string | null;
  /** The obvious next step, such as "Scan a book" on an empty library. */
  action?: EmptyAction | null;
};

/** A centered icon and message for lists with nothing to show yet. */
export function EmptyState({ icon, title, text, action }: Props) {
  return (
    <View style={styles.wrap}>
      <View style={styles.badge}>
        <Ionicons name={icon} size={28} color={colors.primary} />
      </View>
      <Text style={styles.title}>{title}</Text>
      {text ? <Text style={styles.text}>{text}</Text> : null}
      {action ? (
        <View style={styles.action}>
          <Button title={action.label} onPress={action.onPress} />
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { alignItems: 'center', gap: 8, paddingHorizontal: 24, paddingVertical: 48, alignSelf: 'center', maxWidth: 420 },
  badge: {
    width: 64,
    height: 64,
    borderRadius: radius.round,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.primaryTint,
    marginBottom: 8,
  },
  title: { fontSize: typeScale.item, fontWeight: '600', color: colors.text, textAlign: 'center' },
  text: { fontSize: typeScale.body, lineHeight: 21, color: colors.muted, textAlign: 'center' },
  action: { marginTop: 12, minWidth: 200 },
});

/** A load that failed: what couldn't load, why in plain words, and a Try again button. */
export function ErrorState({ title, error, onRetry }: { title: string; error: string; onRetry: () => void }) {
  return <EmptyState icon="cloud-offline-outline" title={title} text={error} action={{ label: 'Try again', onPress: onRetry }} />;
}
