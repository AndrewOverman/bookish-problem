import Ionicons from '@expo/vector-icons/Ionicons';
import { CameraView, useCameraPermissions, type BarcodeScanningResult } from 'expo-camera';
import { Link, Redirect, router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Linking, Platform, Pressable, StyleSheet, Text, TextInput, Vibration, View } from 'react-native';

import { Button } from '../../components/Button';
import { KeyboardScroll } from '../../components/KeyboardScroll';
import { useNavLayout } from '../../components/nav/navItems';
import { colors, radius, typeScale, ui } from '../../components/theme';
import '../../lib/barcodeWasm';
import { normalizeIsbn } from '../../lib/bookApi';

/** How long the guide box shows green after a good read, before the book opens. */
export const READ_FLASH_MS = 250;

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
  const [torch, setTorch] = useState(false);
  // Briefly true after a barcode reads, so the guide box turns green.
  const [read, setRead] = useState(false);
  const handled = useRef(false);
  const readTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Only run the camera while this tab is visible. The torch goes off with it.
  useFocusEffect(
    useCallback(() => {
      handled.current = false;
      setRead(false);
      setActive(true);
      return () => {
        setActive(false);
        setTorch(false);
      };
    }, []),
  );
  useEffect(() => () => {
    if (readTimer.current) clearTimeout(readTimer.current);
  }, []);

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
    if (!normalizeIsbn(data)) return open(data);
    // A short buzz where it's short: iPhones only offer a long one, so they rely on the green box.
    if (Platform.OS !== 'ios') Vibration.vibrate(40);
    setRead(true);
    readTimer.current = setTimeout(() => open(data), READ_FLASH_MS);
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
          <>
            {active && (
              <CameraView
                testID="camera"
                style={StyleSheet.absoluteFill}
                facing="back"
                enableTorch={torch}
                barcodeScannerSettings={{ barcodeTypes: ['ean13', 'upc_a', 'ean8'] }}
                onBarcodeScanned={onScanned}
              />
            )}
            {/* Where to hold the barcode; it turns green when one reads. */}
            <View pointerEvents="none" style={styles.guideWrap}>
              <View testID="scan-guide" style={[styles.guide, read && styles.guideRead]} />
              <Text style={styles.guideText} accessibilityLiveRegion="polite">
                {read ? 'Got it' : 'Line up the barcode inside the box'}
              </Text>
            </View>
            {/* Browsers can't switch the light on. */}
            {Platform.OS !== 'web' ? (
              <Pressable
                onPress={() => setTorch((on) => !on)}
                accessibilityRole="switch"
                accessibilityLabel="Torch"
                accessibilityState={{ checked: torch }}
                style={[styles.torch, torch && styles.torchOn]}
              >
                <Ionicons name={torch ? 'flashlight' : 'flashlight-outline'} size={22} color={torch ? colors.ink : '#FFFFFF'} />
              </Pressable>
            ) : null}
          </>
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
    borderRadius: radius.card,
    overflow: 'hidden',
    backgroundColor: '#000',
    justifyContent: 'center',
  },
  guideWrap: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, alignItems: 'center', justifyContent: 'center', gap: 12 },
  // Book barcodes are wide and short.
  guide: { width: '78%', height: 120, borderRadius: 12, borderWidth: 3, borderColor: 'rgba(255,255,255,0.85)' },
  guideRead: { borderColor: '#4CAF50', backgroundColor: 'rgba(76,175,80,0.18)' },
  guideText: {
    color: '#FFFFFF',
    fontSize: typeScale.body,
    fontWeight: '600',
    textShadowColor: 'rgba(0,0,0,0.6)',
    textShadowRadius: 4,
  },
  torch: {
    position: 'absolute',
    top: 12,
    right: 12,
    width: 44,
    height: 44,
    borderRadius: radius.round,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(0,0,0,0.45)',
  },
  torchOn: { backgroundColor: colors.brass },
  bulk: { alignItems: 'center', gap: 2, paddingVertical: 8 },
  bulkText: { color: colors.primary, fontWeight: '600', fontSize: typeScale.body },
  permission: { padding: 24, gap: 16, backgroundColor: colors.surface, flex: 1, justifyContent: 'center' },
});
