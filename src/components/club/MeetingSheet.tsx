import { useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';

import { isoDate, MAX_MEETING_PLACE, parseMeeting } from '../../lib/clubs';
import { friendlyError } from '../../lib/errors';
import { Button } from '../Button';
import { Sheet } from '../Sheet';
import { colors, typeScale, ui } from '../theme';

type Props = {
  visible: boolean;
  meetingAt: string | null;
  place: string | null;
  onClose: () => void;
  onSave: (meetingAt: Date | null, place: string | null) => Promise<void>;
};

/** The owner sets when and where the club meets (or clears it). */
export function MeetingSheet({ visible, ...rest }: Props) {
  // Remounted each time it opens, so it starts from what's saved.
  return visible ? <MeetingForm {...rest} /> : null;
}

function timeText(d: Date) {
  return `${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}`;
}

function MeetingForm({ meetingAt, place: savedPlace, onClose, onSave }: Omit<Props, 'visible'>) {
  const saved = meetingAt ? new Date(meetingAt) : null;
  const [date, setDate] = useState(saved ? isoDate(saved) : '');
  const [time, setTime] = useState(saved ? timeText(saved) : '19:00');
  const [place, setPlace] = useState(savedPlace ?? '');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const when = parseMeeting(date, time);
  const invalid = date.trim() !== '' && !when;

  const save = async (clear = false) => {
    setSaving(true);
    setError(null);
    try {
      await onSave(clear ? null : when, clear ? null : place);
      onClose();
    } catch (e) {
      setError(friendlyError(e));
      setSaving(false);
    }
  };

  return (
    <Sheet
      visible
      title="Meeting"
      onClose={onClose}
      footer={
        <View style={styles.footer}>
          {error ? <Text style={styles.error}>{error}</Text> : null}
          <Button title="Save" onPress={() => save()} disabled={!when} loading={saving} />
          {saved || savedPlace ? <Button title="Clear meeting" variant="danger" onPress={() => save(true)} /> : null}
        </View>
      }
    >
      <View style={styles.row}>
        <View style={styles.field}>
          <Text style={styles.label}>Date</Text>
          <TextInput
            style={[ui.input, invalid && { borderColor: colors.danger }]}
            value={date}
            onChangeText={setDate}
            placeholder="YYYY-MM-DD"
            placeholderTextColor={colors.muted}
            maxLength={10}
            keyboardType="numbers-and-punctuation"
            accessibilityLabel="Meeting date"
          />
        </View>
        <View style={styles.field}>
          <Text style={styles.label}>Time</Text>
          <TextInput
            style={ui.input}
            value={time}
            onChangeText={setTime}
            placeholder="19:00"
            placeholderTextColor={colors.muted}
            maxLength={8}
            accessibilityLabel="Meeting time"
          />
        </View>
      </View>
      {invalid ? <Text style={styles.error}>Use a date like 2026-11-21 and a time like 19:00 or 7:00 pm</Text> : null}
      <View style={styles.fieldFull}>
        <Text style={styles.label}>Place (optional)</Text>
        <TextInput
          style={ui.input}
          value={place}
          onChangeText={setPlace}
          placeholder="Joe's Café, or a video call link"
          placeholderTextColor={colors.muted}
          maxLength={MAX_MEETING_PLACE}
          accessibilityLabel="Meeting place"
        />
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: 12 },
  field: { flex: 1, gap: 6 },
  fieldFull: { gap: 6 },
  label: { fontSize: typeScale.body, fontWeight: '700', color: colors.text },
  footer: { gap: 8 },
  error: { color: colors.danger, fontSize: typeScale.fine },
});
