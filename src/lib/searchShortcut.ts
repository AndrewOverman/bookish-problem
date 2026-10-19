import { router } from 'expo-router';
import { useEffect } from 'react';
import { Platform } from 'react-native';

type Listener = () => void;
const listeners = new Set<Listener>();

/** Lets the Search page put the cursor in its box when the "/" shortcut is pressed. */
export function onSearchFocusRequest(listener: Listener) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** True when the key press is going into a text field, where "/" is just a character. */
function typingInField(target: EventTarget | null) {
  const el = target as { tagName?: string; isContentEditable?: boolean } | null;
  return !!el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || !!el.isContentEditable);
}

/** On computers, "/" from anywhere opens Search with the cursor in the box, as on many sites. */
export function useSlashToSearch(enabled: boolean) {
  useEffect(() => {
    if (!enabled || Platform.OS !== 'web' || typeof document === 'undefined') return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== '/' || e.metaKey || e.ctrlKey || e.altKey || typingInField(e.target)) return;
      e.preventDefault();
      router.navigate('/search');
      // The page may still be mounting; it also focuses itself when it opens.
      listeners.forEach((l) => l());
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [enabled]);
}
