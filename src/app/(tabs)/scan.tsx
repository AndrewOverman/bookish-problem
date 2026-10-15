import { CameraView, useCameraPermissions, type BarcodeScanningResult } from 'expo-camera';
import { Link, Redirect, router, useFocusEffect } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { Button } from '../../components/Button';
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
    router.push({ pathname: '/book/[isbn]', params: { isbn } });
  }

  function onScanned({ data }: BarcodeScanningResult) {
    if (handled.current) return;
    handled.current = true;
    open(data);
  }

  return (
    <View style={[ui.screen, ui.content]}>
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
            <Text style={[ui.body, { textAlign: 'center' }]}>Allow camera access to scan the barcode on the back of a book.</Text>
            <Button title="Allow camera" onPress={requestPermission} />
          </View>
        )}
      </View>
      {message && <Text style={{ color: colors.danger }}>{message}</Text>}
      <Text style={ui.subtitle}>Or type the ISBN</Text>
      <TextInput
        style={ui.input}
        placeholder="978…"
        placeholderTextColor={colors.muted}
        keyboardType="number-pad"
        value={manual}
        onChangeText={setManual}
        onSubmitEditing={() => open(manual)}
        returnKeyType="go"
      />
      <Button title="Look up" onPress={() => open(manual)} disabled={!manual.trim()} />
      <Link href="/bulk-add" asChild>
        <Pressable accessibilityRole="link" style={styles.bulk}>
          <Text style={ui.subtitle}>Adding a stack of books, or using a Bluetooth scanner?</Text>
          <Text style={styles.bulkText}>Bulk add</Text>
        </Pressable>
      </Link>
    </View>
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
