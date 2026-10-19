import { CameraView, useCameraPermissions, type BarcodeScanningResult } from 'expo-camera';
import { Link, Redirect, router, useFocusEffect } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { Linking, Platform, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { Button } from '../../components/Button';
import { KeyboardScroll } from '../../components/KeyboardScroll';
import { useNavLayout } from '../../components/nav/navItems';
import { colors, ui } from '../../components/theme';
import '../../lib/barcodeWasm';
import { normalizeIsbn } from '../../lib/bookApi';

export default function ScanScreen() {
  // Scanning is a phone feature; on wide web screens Search takes an ISBN instead.
  if (useNavLayout() !== 'phone') return <Redirect href="/search" />;
  return <Scanner />;
}

function Scanner() {
  const [permission, requestPermission] = useCameraPermissions();
  const [active, setActive] = useState(false);
  const [manual, setManual] = useState('');
  const [message, setMessage] = useState<string | null>(null);
  const handled = useRef(false);

  // Only run the camera while this tab is visible.
  useFocusEffect(
    useCallback(() => {
      handled.current = false;
      setActive(true);
      return () => setActive(false);
    }, []),
  );

  function open(raw: string) {
    const isbn = normalizeIsbn(raw);
    if (!isbn) {
      setMessage("That doesn't look like a book ISBN. Book barcodes start with 978 or 979.");
      handled.current = false;
      return;
    }
    setMessage(null);
    // `from` lets the book page offer "Scan another" once the book is added.
    router.push({ pathname: '/book/[isbn]', params: { isbn, from: 'scan' } });
  }

  function onScanned({ data }: BarcodeScanningResult) {
    if (handled.current) return;
    handled.current = true;
    open(data);
  }

  // The iPhone number pad has no Return key, so a complete ISBN-13 is looked up as soon as it's typed.
  // An ISBN-10 waits for Look up, because its ten digits could be the start of an ISBN-13.
  function type(text: string) {
    setManual(text);
    if (/^97[89]\d{10}$/.test(text.replace(/[\s-]/g, ''))) open(text);
  }

  return (
    // Scrolls so the ISBN box and Look up stay above the keyboard.
    <KeyboardScroll testID="scan-page" style={ui.screen} contentContainerStyle={ui.content}>
      <View style={styles.cameraBox}>
        {!permission ? null : permission.granted ? (
          active && (
            <CameraView
              style={StyleSheet.absoluteFill}
              facing="back"
              barcodeScannerSettings={{ barcodeTypes: ['ean13', 'upc_a', 'ean8'] }}
              onBarcodeScanned={onScanned}
            />
          )
        ) : (
          <View style={styles.permission}>
            {permission.canAskAgain ? (
              <>
                <Text style={[ui.body, { textAlign: 'center' }]}>Allow camera access to scan the barcode on the back of a book.</Text>
                <Button title="Allow camera" onPress={requestPermission} />
              </>
            ) : Platform.OS === 'web' ? (
              // Once refused, browsers won't ask again; only the site settings can undo it.
              <Text style={[ui.body, { textAlign: 'center' }]}>
                Camera access is blocked. Allow it for this site in your browser’s settings, then come back.
              </Text>
            ) : (
              // Once refused, the phone won't ask again, so "Allow camera" would do nothing.
              <>
                <Text style={[ui.body, { textAlign: 'center' }]}>
                  Camera access is turned off for Bookish Problem. Turn it on in Settings to scan barcodes.
                </Text>
                <Button title="Open Settings" onPress={() => void Linking.openSettings()} />
              </>
            )}
          </View>
        )}
      </View>
      {message && <Text style={{ color: colors.danger }}>{message}</Text>}
      <Text style={ui.subtitle}>Or type the ISBN (13 or 10 digits)</Text>
      <TextInput
        style={ui.input}
        placeholder="978…"
        placeholderTextColor={colors.muted}
        keyboardType="number-pad"
        value={manual}
        onChangeText={type}
        onSubmitEditing={() => open(manual)}
        returnKeyType="go"
      />
      {/* The number pad has no X, which some ISBN-10s end with. Offered once the other nine digits are in. */}
      {/^\d{9}$/.test(manual.replace(/\D/g, '')) && !/x/i.test(manual) ? (
        <Button title="Add X to the end" variant="secondary" onPress={() => setManual(`${manual.trim()}X`)} />
      ) : null}
      <Button title="Look up" onPress={() => open(manual)} disabled={!manual.trim()} />
      <Link href="/bulk-add" asChild>
        <Pressable accessibilityRole="link" style={styles.bulk}>
          <Text style={ui.subtitle}>Adding a stack of books, or using a Bluetooth scanner?</Text>
          <Text style={styles.bulkText}>Bulk add</Text>
        </Pressable>
      </Link>
    </KeyboardScroll>
  );
}

const styles = StyleSheet.create({
  cameraBox: {
    height: 320,
    borderRadius: 16,
    overflow: 'hidden',
    backgroundColor: '#000',
    justifyContent: 'center',
  },
  bulk: { alignItems: 'center', gap: 2, paddingVertical: 8 },
  bulkText: { color: colors.primary, fontWeight: '600', fontSize: 15 },
  permission: { padding: 24, gap: 16, backgroundColor: colors.surface, flex: 1, justifyContent: 'center' },
});
