import { useContext, useEffect } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';

import { useIsWide } from './layout';
import { colors } from './theme';

/** How long a toast stays up, matching the tag editor's Undo. */
export const TOAST_MS = 5000;

export type ToastAction = { label: string; onPress: () => void };
export type ToastMessage = { text: string; actions?: ToastAction[] };

type Props = { message: ToastMessage | null; onDismiss: () => void };

/**
 * A short note that floats at the bottom of the screen, such as "Added to your library", with
 * optional actions like View and Undo. It goes away by itself, or when an action is pressed.
 */
export function Toast({ message, onDismiss }: Props) {
  const wide = useIsWide();
  // Clear of the home indicator; read from context so it also works outside a provider.
  const bottomInset = useContext(SafeAreaInsetsContext)?.bottom ?? 0;

  useEffect(() => {
    if (!message) return;
    const timer = setTimeout(onDismiss, TOAST_MS);
    return () => clearTimeout(timer);
  }, [message, onDismiss]);

  if (!message) return null;
  return (
    <View
      pointerEvents="box-none"
      style={[styles.wrap, wide ? styles.wideWrap : { bottom: bottomInset + 16 }]}
    >
      <View style={styles.toast} accessibilityLiveRegion="polite" role="status">
        <Text style={styles.text} numberOfLines={2}>
          {message.text}
        </Text>
        {message.actions?.map((a) => (
          <Pressable
            key={a.label}
            onPress={() => {
              onDismiss();
              a.onPress();
            }}
            accessibilityRole="button"
            hitSlop={8}
            style={styles.action}
          >
            <Text style={styles.actionText}>{a.label}</Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { position: 'absolute', left: 12, right: 12, alignItems: 'center' },
  wideWrap: { left: undefined, right: 24, bottom: 24 },
  toast: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    maxWidth: 480,
    width: '100%',
    paddingLeft: 16,
    paddingRight: 6,
    minHeight: 48,
    borderRadius: 12,
    backgroundColor: colors.ink,
    ...Platform.select({
      web: { boxShadow: '0 8px 24px rgba(31, 27, 22, 0.25)' },
      default: { shadowColor: '#000', shadowOpacity: 0.25, shadowRadius: 12, shadowOffset: { width: 0, height: 6 }, elevation: 8 },
    }),
  },
  text: { flex: 1, color: colors.paper, fontSize: 15, paddingVertical: 12 },
  action: { minHeight: 44, minWidth: 44, paddingHorizontal: 10, alignItems: 'center', justifyContent: 'center' },
  actionText: { color: colors.brass, fontWeight: '700', fontSize: 15 },
});
