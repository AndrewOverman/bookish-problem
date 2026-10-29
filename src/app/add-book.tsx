import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View, type TextInputProps } from 'react-native';

import { Button } from '../components/Button';
import { pageStyle, useIsWide } from '../components/layout';
import { SignInPrompt } from '../components/SignInPrompt';
import { colors, radius, typeScale, ui } from '../components/theme';
import { useAuth } from '../lib/auth';
import { normalizeIsbn } from '../lib/bookApi';
import { addManualBook, EMPTY_MANUAL_FORM, MANUAL_FORMATS, type ManualBookForm } from '../lib/manualBook';
import type { Shelf } from '../lib/types';
import { friendlyError } from '../lib/errors';

/** Add a book the catalogues don't know by typing its details. */
export default function AddBookScreen() {
  const { isbn } = useLocalSearchParams<{ isbn?: string }>();
  const { session } = useAuth();
  const wide = useIsWide();
  const [form, setForm] = useState<ManualBookForm>(() => ({ ...EMPTY_MANUAL_FORM, isbn: (isbn && normalizeIsbn(isbn)) || '' }));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [added, setAdded] = useState<{ title: string; shelf: Shelf; isbn13: string | null } | null>(null);

  if (!session) return <SignInPrompt what="books you add yourself" title="Add a book" />;

  const set = (key: keyof ManualBookForm) => (value: string) => setForm((f) => ({ ...f, [key]: value }));

  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      const edition = await addManualBook(session.user.id, form);
      setAdded({ title: edition.title, shelf: form.shelf, isbn13: edition.isbn13 });
    } catch (e) {
      setError(friendlyError(e));
    } finally {
      setBusy(false);
    }
  };

  if (added) {
    return (
      <ScrollView style={ui.screen} contentContainerStyle={[ui.content, pageStyle('narrow', wide), styles.content]}>
        <Text style={ui.title}>Added “{added.title}”</Text>
        <Text style={ui.subtitle}>It’s on your {added.shelf === 'library' ? 'library' : 'wishlist'} now.</Text>
        <View style={wide ? styles.buttonRow : styles.buttonColumn}>
          {added.isbn13 ? (
            <Button
              title="Open the book"
              onPress={() => router.replace({ pathname: '/book/[isbn]', params: { isbn: added.isbn13! } })}
            />
          ) : null}
          <Button
            title={added.shelf === 'library' ? 'Go to my library' : 'Go to my wishlist'}
            variant={added.isbn13 ? 'secondary' : 'primary'}
            onPress={() => router.navigate(added.shelf === 'library' ? '/' : '/wishlist')}
          />
          <Button
            title="Add another"
            variant="secondary"
            onPress={() => {
              setForm({ ...EMPTY_MANUAL_FORM, shelf: added.shelf });
              setAdded(null);
            }}
          />
        </View>
      </ScrollView>
    );
  }

  return (
    <ScrollView
      style={ui.screen}
      contentContainerStyle={[ui.content, pageStyle('narrow', wide), styles.content]}
      keyboardShouldPersistTaps="handled"
    >
      <Text style={ui.subtitle}>Can’t find a book? Type in what you know. Only the title is needed.</Text>

      <Field label="Title" value={form.title} onChangeText={set('title')} autoFocus testID="manual-title" />
      <Field label="Author(s)" hint="Separate several with commas" value={form.authors} onChangeText={set('authors')} />
      <Field label="Edition" hint="For example, Signed first edition" value={form.edition} onChangeText={set('edition')} />

      <Text style={styles.label}>Format</Text>
      <View style={styles.chips}>
        {MANUAL_FORMATS.map((f) => {
          const on = form.format === f;
          return (
            <Pressable
              key={f}
              onPress={() => set('format')(on ? '' : f)}
              accessibilityRole="radio"
              accessibilityState={{ checked: on }}
              style={[styles.chip, on && styles.chipOn]}
            >
              <Text style={[styles.chipText, on && styles.chipTextOn]}>{f}</Text>
            </Pressable>
          );
        })}
      </View>

      <Field label="Publisher" value={form.publisher} onChangeText={set('publisher')} />
      <View style={styles.pair}>
        <View style={{ flex: 1 }}>
          <Field label="Year" value={form.year} onChangeText={set('year')} keyboardType="number-pad" maxLength={4} />
        </View>
        <View style={{ flex: 1 }}>
          <Field label="Pages" value={form.pages} onChangeText={set('pages')} keyboardType="number-pad" maxLength={5} />
        </View>
      </View>
      <Field label="ISBN" hint="Leave blank if the book doesn’t have one" value={form.isbn} onChangeText={set('isbn')} keyboardType="number-pad" />

      <Text style={styles.label}>Add to</Text>
      <View style={styles.chips}>
        {(['library', 'wishlist'] as Shelf[]).map((s) => {
          const on = form.shelf === s;
          return (
            <Pressable
              key={s}
              onPress={() => setForm((f) => ({ ...f, shelf: s }))}
              accessibilityRole="radio"
              accessibilityState={{ checked: on }}
              style={[styles.chip, on && styles.chipOn]}
            >
              <Text style={[styles.chipText, on && styles.chipTextOn]}>{s === 'library' ? 'Library' : 'Wishlist'}</Text>
            </Pressable>
          );
        })}
      </View>

      {error ? (
        <Text style={{ color: colors.danger }} accessibilityLiveRegion="polite">
          {error}
        </Text>
      ) : null}
      <View style={wide ? styles.buttonRow : styles.buttonColumn}>
        <Button title="Add book" onPress={save} loading={busy} />
      </View>
    </ScrollView>
  );
}

function Field({ label, hint, ...input }: { label: string; hint?: string } & TextInputProps) {
  return (
    <View style={styles.field}>
      <Text style={styles.label}>{label}</Text>
      <TextInput style={ui.input} accessibilityLabel={label} placeholder={hint} placeholderTextColor={colors.muted} {...input} />
    </View>
  );
}

const styles = StyleSheet.create({
  content: { gap: 14, paddingBottom: 48 },
  field: { gap: 6 },
  label: { fontSize: typeScale.body, fontWeight: '600', color: colors.text },
  pair: { flexDirection: 'row', gap: 12 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.round,
    paddingHorizontal: 12,
    paddingVertical: 8,
    backgroundColor: colors.surface,
  },
  chipOn: { backgroundColor: colors.primary, borderColor: colors.primary },
  chipText: { fontSize: typeScale.body, color: colors.text },
  chipTextOn: { color: colors.primaryText, fontWeight: '600' },
  buttonColumn: { gap: 12, marginTop: 4 },
  buttonRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 12, marginTop: 4 },
});
