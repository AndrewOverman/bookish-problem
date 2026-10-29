import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';

import { Button } from './Button';
import { colors, radius, typeScale } from './theme';

type Props = {
  visible: boolean;
  title: string;
  message: string;
  confirmLabel: string;
  onConfirm: () => void;
  onCancel: () => void;
  /** Shows a spinner on the confirm button and stops both buttons while the action runs. */
  busy?: boolean;
  /** Shown under the message, for example when the action failed. */
  error?: string | null;
};

/** A centred "are you sure?" dialog for actions that can't be undone. Tapping outside cancels. */
export function ConfirmDialog({ visible, title, message, confirmLabel, onConfirm, onCancel, busy, error }: Props) {
  const cancel = () => !busy && onCancel();
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={cancel}>
      <View style={styles.backdrop}>
        <Pressable style={StyleSheet.absoluteFill} onPress={cancel} accessibilityRole="button" accessibilityLabel="Cancel" />
        <View style={styles.card} accessibilityViewIsModal>
          <Text style={styles.title} accessibilityRole="header">
            {title}
          </Text>
          <Text style={styles.message}>{message}</Text>
          {error ? (
            <Text style={styles.error} accessibilityLiveRegion="polite">
              {error}
            </Text>
          ) : null}
          <View style={styles.actions}>
            <View style={styles.action}>
              <Button title="Cancel" variant="secondary" onPress={cancel} disabled={busy} />
            </View>
            <View style={styles.action}>
              <Button title={confirmLabel} variant="danger" onPress={onConfirm} loading={busy} />
            </View>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 24, backgroundColor: colors.scrim },
  card: { width: '100%', maxWidth: 400, backgroundColor: colors.background, borderRadius: radius.card, padding: 20, gap: 10 },
  title: { fontSize: typeScale.section, fontWeight: '700', color: colors.text },
  message: { fontSize: typeScale.body, lineHeight: 21, color: colors.text },
  error: { color: colors.danger, fontSize: typeScale.fine },
  actions: { flexDirection: 'row', gap: 12, marginTop: 8 },
  action: { flex: 1 },
});
