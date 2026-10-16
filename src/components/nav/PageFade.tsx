import { type ReactElement, useEffect, useRef, useState } from 'react';
import Animated, {
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';

/** How long a page takes to fade in, in milliseconds. */
export const PAGE_FADE_MS = 220;

/** Screens that draw over the page beneath them, which should still be there, unchanged, when they close. */
const OVERLAYS = new Set(['shelf/[id]']);

type StackState = { index: number; routes: { key: string; name: string }[] };

type Props = {
  route: { key: string; name: string };
  navigation: {
    getState: () => StackState;
    addListener: (event: 'focus' | 'blur', callback: () => void) => () => void;
  };
  children: ReactElement;
};

/**
 * Fades a page in when it opens and when the user comes back to it, so moving between pages on
 * the web doesn't snap. Phones get the platform's own slide instead, so this is only used on the web.
 */
export function PageFade({ route, navigation, children }: Props) {
  const reduceMotion = useReducedMotion();
  const reduceMotionRef = useRef(reduceMotion);
  useEffect(() => {
    reduceMotionRef.current = reduceMotion;
  }, [reduceMotion]);

  // The app's first page shows straight away; anything opened after it fades in.
  const [fadesOnOpen] = useState(
    () => !reduceMotion && !OVERLAYS.has(route.name) && navigation.getState().routes[0]?.key !== route.key,
  );
  const opacity = useSharedValue(fadesOnOpen ? 0 : 1);
  // Set when an overlay (the open book) covers this page: it stayed visible underneath, so it
  // shouldn't fade back in when the overlay closes.
  const coveredByOverlay = useRef(false);

  useEffect(() => {
    if (OVERLAYS.has(route.name)) return;
    const fadeIn = () => {
      opacity.value = 0;
      opacity.value = withTiming(1, { duration: PAGE_FADE_MS, easing: Easing.out(Easing.quad) });
    };
    if (fadesOnOpen) {
      opacity.value = withTiming(1, { duration: PAGE_FADE_MS, easing: Easing.out(Easing.quad) });
    }
    const offFocus = navigation.addListener('focus', () => {
      const skip = coveredByOverlay.current || reduceMotionRef.current;
      coveredByOverlay.current = false;
      if (skip) {
        opacity.value = 1;
      } else if (opacity.value >= 1) {
        // Below 1 means the opening fade is still running; let it finish rather than restart it.
        fadeIn();
      }
    });
    const offBlur = navigation.addListener('blur', () => {
      const state = navigation.getState();
      coveredByOverlay.current = OVERLAYS.has(state.routes[state.index]?.name ?? '');
    });
    return () => {
      offFocus();
      offBlur();
    };
  }, [fadesOnOpen, navigation, opacity, route.name]);

  const style = useAnimatedStyle(() => ({ opacity: opacity.value }));

  if (OVERLAYS.has(route.name)) return children;
  return <Animated.View style={[{ flex: 1 }, style]}>{children}</Animated.View>;
}
