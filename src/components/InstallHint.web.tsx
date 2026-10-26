import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { colors, radius, typeScale } from './theme';

type InstallPromptEvent = Event & { prompt: () => Promise<void> };

declare global {
  interface Window {
    /** Saved by public/index.html when Chrome on Android offers to install the app. */
    __installPrompt?: InstallPromptEvent;
  }
}

const DISMISSED_KEY = 'installHintDismissed';

function isInstalled() {
  return (
    window.matchMedia('(display-mode: standalone)').matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  );
}

function isIos() {
  // iPadOS reports itself as a Mac, so also check for touch.
  return /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
}

function wasDismissed() {
  try {
    return localStorage.getItem(DISMISSED_KEY) === '1';
  } catch {
    return false;
  }
}

function initialMode() {
  if (isInstalled() || wasDismissed()) return null;
  if (isIos()) return 'ios';
  return window.__installPrompt ? 'prompt' : null;
}

/** Banner that tells people they can add the web app to their home screen. */
export function InstallHint() {
  const [mode, setMode] = useState<'ios' | 'prompt' | null>(initialMode);

  useEffect(() => {
    if (isInstalled() || wasDismissed() || isIos()) return;
    const onPrompt = (event: Event) => {
      event.preventDefault();
      window.__installPrompt = event as InstallPromptEvent;
      setMode('prompt');
    };
    const onInstalled = () => setMode(null);
    window.addEventListener('beforeinstallprompt', onPrompt);
    window.addEventListener('appinstalled', onInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', onPrompt);
      window.removeEventListener('appinstalled', onInstalled);
    };
  }, []);

  if (!mode) return null;

  function dismiss() {
    try {
      localStorage.setItem(DISMISSED_KEY, '1');
    } catch {}
    setMode(null);
  }

  async function install() {
    const prompt = window.__installPrompt;
    window.__installPrompt = undefined;
    setMode(null);
    await prompt?.prompt();
  }

  return (
    <View style={styles.banner}>
      <Text style={styles.text}>
        {mode === 'ios'
          ? 'Install Bookish Problem: tap Share, then "Add to Home Screen".'
          : 'Install Bookish Problem on your home screen.'}
      </Text>
      {mode === 'prompt' && (
        <Pressable accessibilityRole="button" onPress={install} style={styles.install}>
          <Text style={styles.installLabel}>Install</Text>
        </Pressable>
      )}
      <Pressable accessibilityRole="button" accessibilityLabel="Dismiss" onPress={dismiss} hitSlop={8}>
        <Text style={styles.close}>✕</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 10,
    backgroundColor: colors.surface,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  text: { flex: 1, fontSize: typeScale.body, color: colors.text },
  install: { backgroundColor: colors.primary, borderRadius: radius.small, paddingVertical: 6, paddingHorizontal: 12 },
  installLabel: { color: colors.primaryText, fontWeight: '600' },
  close: { fontSize: typeScale.body, color: colors.muted },
});
