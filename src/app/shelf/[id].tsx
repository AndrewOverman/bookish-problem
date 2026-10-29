import Ionicons from '@expo/vector-icons/Ionicons';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  BackHandler,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import Animated, {
  Easing,
  Extrapolation,
  interpolate,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { scheduleOnRN } from 'react-native-worklets';

import { CopyDetails } from '../../components/bookshelf/CopyDetails';
import { KeyboardScroll } from '../../components/KeyboardScroll';
import { CoverFace } from '../../components/bookshelf/BookFaces';
import { bookLook } from '../../components/bookshelf/bookLook';
import { useIsWide } from '../../components/layout';
import { useNavLayout } from '../../components/nav/navItems';
import { RAIL_WIDTH, SIDEBAR_WIDTH } from '../../components/nav/WebSidebar';
import { colors, radius, ui } from '../../components/theme';
import { useAuth } from '../../lib/auth';
import { getUserBook } from '../../lib/collection';
import { friendlyError } from '../../lib/errors';
import { getProfile } from '../../lib/friends';
import { openedRect, peekUserBook, type Rect } from '../../lib/openBook';
import { useSpineTheme } from '../../lib/spineTheme';
import { isFinished } from '../../lib/statuses';
import type { UserBook } from '../../lib/types';

// Animation timeline, as fractions of `progress`:
// 0 → LIFTED   the book leaves the shelf and turns to face you, centred on screen
// LIFTED → OPENED   the front cover swings open on its hinge, ending as an open book
//                   centred on screen (inside cover on the left, first page on the right)
// OPENED → 1   the first page grows to fill the screen and the details fade in
// Each stage gets its own duration, with pauses once the book is centred and once
// it lies open, so the opening is slow enough to watch.
const LIFTED = 0.3;
const OPENED = 0.65;
const LIFT_MS = 360;
const HOLD_MS = 180;
const SPREAD_MS = 210;
const SWING_MS = 720;
const GROW_MS = 330;
// Closing is quicker than opening: by then you've seen the animation and just want the shelf back.
const CLOSE_MS = 350;
/** How fast a tap during the opening jumps to the open book. */
const SKIP_MS = 120;
const clamp = Extrapolation.CLAMP;

function parseOrigin(p: { x?: string; y?: string; w?: string; h?: string }): Rect | null {
  const [x, y, width, height] = [p.x, p.y, p.w, p.h].map(Number);
  return [x, y, width, height].every(Number.isFinite) && width > 0 && height > 0 ? { x, y, width, height } : null;
}

/** A copy on someone's shelf, opened like a book out of the spot it was tapped. */
export default function OpenBookScreen() {
  const params = useLocalSearchParams<{ id: string; from?: string; x?: string; y?: string; w?: string; h?: string }>();
  const { id } = params;
  const { session } = useAuth();
  const spineTheme = useSpineTheme().theme;
  const { width: W, height: H } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const reduceMotion = useReducedMotion();
  const wide = useIsWide();
  // On wide screens this page sits beside the sidebar, but the book is placed in window coordinates
  // (where it was tapped) and the backdrop dims the sidebar too, so the page reaches back over it.
  const navLayout = useNavLayout();
  const sidebarWidth = navLayout === 'rail' ? RAIL_WIDTH : navLayout === 'sidebar' ? SIDEBAR_WIDTH : 0;

  const [item, setItem] = useState<UserBook | null>(() => peekUserBook(id) ?? null);
  const [ownerName, setOwnerName] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Only animate when we know where the book came from and what it looks like on the first frame.
  const [origin] = useState(() => (peekUserBook(id) ? parseOrigin(params) : null));
  const animated = !!origin && !reduceMotion;
  const fromSpine = params.from !== 'covers';
  const progress = useSharedValue(animated ? 0 : 1);
  const closing = useRef(false);

  const reload = useCallback(
    () =>
      getUserBook(id).then(
        (fresh) => (fresh ? setItem(fresh) : setError('This book is no longer on the shelf.')),
        (e) => setError(friendlyError(e)),
      ),
    [id],
  );

  // Reloads when coming back from the edition page too, which can change or remove this copy.
  useFocusEffect(
    useCallback(() => {
      reload();
    }, [reload]),
  );

  const ownerId = item?.user_id;
  const isOwner = !!session && ownerId === session.user.id;
  useEffect(() => {
    if (!ownerId || isOwner) return;
    getProfile(ownerId).then((p) => setOwnerName(p ? p.display_name || `@${p.username}` : null));
  }, [ownerId, isOwner]);

  // True while the book is still opening; a tap then skips to the open book.
  const [opening, setOpening] = useState(animated);
  useEffect(() => {
    if (!animated) return;
    progress.set(
      withSequence(
        withTiming(LIFTED, { duration: LIFT_MS, easing: Easing.out(Easing.cubic) }),
        withDelay(HOLD_MS, withTiming(OPENED, { duration: SWING_MS, easing: Easing.inOut(Easing.quad) })),
        withDelay(
          SPREAD_MS,
          withTiming(1, { duration: GROW_MS, easing: Easing.inOut(Easing.cubic) }, (finished) => {
            if (finished) scheduleOnRN(setOpening, false);
          }),
        ),
      ),
    );
  }, [animated, progress]);

  const skipOpening = () => {
    setOpening(false);
    progress.set(withTiming(1, { duration: SKIP_MS, easing: Easing.out(Easing.cubic) }));
  };

  const leave = useCallback(() => (router.canGoBack() ? router.back() : router.replace('/')), []);

  const close = useCallback(() => {
    if (closing.current) return;
    closing.current = true;
    if (!animated) return leave();
    // Play the opening in reverse so the book goes back onto the shelf.
    progress.set(
      withTiming(0, { duration: CLOSE_MS, easing: Easing.inOut(Easing.cubic) }, (finished) => {
        if (finished) scheduleOnRN(leave);
      }),
    );
  }, [animated, progress, leave]);

  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      close();
      return true;
    });
    return () => sub.remove();
  }, [close]);

  // Escape closes the book in a browser, like any other dialog.
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined') return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [close]);

  // Where the closed book sits once it's lifted off the shelf: a cover-shaped book, centred.
  // Sized so the open book (two covers wide) still fits across the screen.
  const bookH = Math.min(Math.min(W * 0.44, 240) * 1.5, H * 0.6);
  const bookW = bookH / 1.5;
  const mid = { x: (W - bookW) / 2, y: (H - bookH) / 2 };
  const end = openedRect(W, H, wide);
  const start = origin ?? end;

  const backdropStyle = useAnimatedStyle(() => ({
    opacity: interpolate(progress.value, [0, LIFTED], [0, wide ? 0.6 : 0.55], clamp),
  }));

  const bookStyle = useAnimatedStyle(() => {
    const p = progress.value;
    const steps = [0, LIFTED, OPENED, 1];
    return {
      // While it opens, slide right by half a cover so the open book ends up centred.
      left: interpolate(p, steps, [start.x, mid.x, mid.x + bookW / 2, end.x], clamp),
      top: interpolate(p, steps, [start.y, mid.y, mid.y, end.y], clamp),
      width: interpolate(p, steps, [start.width, bookW, bookW, end.width], clamp),
      height: interpolate(p, steps, [start.height, bookH, bookH, end.height], clamp),
      borderRadius: interpolate(p, [OPENED, 1], [4, wide ? 8 : 0], clamp),
    };
  });

  // The cover is laid out once at its lifted size and scaled to fit the book while it moves,
  // so its title doesn't re-wrap on every frame.
  const coverScaleStyle = useAnimatedStyle(() => {
    const p = progress.value;
    return {
      transform: [
        { scaleX: interpolate(p, [0, LIFTED], [start.width / bookW, 1], clamp) },
        { scaleY: interpolate(p, [0, LIFTED], [start.height / bookH, 1], clamp) },
      ],
    };
  });

  const coverStyle = useAnimatedStyle(() => {
    const p = progress.value;
    return {
      opacity: interpolate(p, [OPENED, OPENED + 0.12], [1, 0], clamp),
      transform: [{ perspective: 1400 }, { rotateY: `${interpolate(p, [LIFTED, OPENED], [0, -180], clamp)}deg` }],
    };
  });

  // Past edge-on, the cover shows its inside instead of its front.
  const halfway = LIFTED + (OPENED - LIFTED) / 2;
  const frontStyle = useAnimatedStyle(() => ({ opacity: progress.value < halfway ? 1 : 0 }));
  const insideStyle = useAnimatedStyle(() => ({ opacity: progress.value < halfway ? 0 : 1 }));

  // Coming off a spine, the book shows its cloth until it has turned to face you.
  const spineStyle = useAnimatedStyle(() => ({
    opacity: interpolate(progress.value, [LIFTED * 0.6, LIFTED], [1, 0], clamp),
  }));

  const contentStyle = useAnimatedStyle(() => ({
    opacity: interpolate(progress.value, [0.72, 1], [0, 1], clamp),
  }));

  return (
    <View style={[StyleSheet.absoluteFill, sidebarWidth > 0 && { left: -sidebarWidth, width: W, right: undefined }]}>
      <Animated.View style={[StyleSheet.absoluteFill, styles.backdrop, backdropStyle]}>
        {/* On wide screens the page shows around the book; clicking it closes the book. */}
        {wide ? (
          <Pressable
            style={StyleSheet.absoluteFill}
            onPress={close}
            accessibilityLabel="Close book"
            // Keyboard and screen reader users have the close button and Escape.
            focusable={false}
            importantForAccessibility="no"
          />
        ) : null}
      </Animated.View>
      <Animated.View style={[styles.book, bookStyle]}>
        <Animated.View style={[StyleSheet.absoluteFill, contentStyle]}>
          {wide ? (
            item ? (
              <CopyDetails item={item} ownerName={ownerName} editable={isOwner} onChanged={reload} onRemoved={leave} layout="spread" />
            ) : (
              <View style={styles.spreadStatus}>
                {error ? (
                  <Text style={ui.empty}>{error}</Text>
                ) : (
                  <ActivityIndicator color={colors.primary} />
                )}
              </View>
            )
          ) : (
            // Scrolls the notes box above the keyboard.
            <KeyboardScroll
              style={styles.page}
              contentContainerStyle={{ paddingBottom: insets.bottom + 32 }}
            >
              {item ? (
                <CopyDetails
                  item={item}
                  ownerName={ownerName}
                  editable={isOwner}
                  onChanged={reload}
                  onRemoved={leave}
                  topInset={insets.top}
                />
              ) : error ? (
                <Text style={[ui.empty, { marginTop: insets.top + 96 }]}>{error}</Text>
              ) : (
                <ActivityIndicator style={{ marginTop: insets.top + 96 }} color={colors.primary} />
              )}
            </KeyboardScroll>
          )}
          <Pressable
            onPress={close}
            accessibilityRole="button"
            accessibilityLabel="Close book"
            hitSlop={12}
            style={[styles.close, wide ? styles.spreadClose : { top: insets.top + 12, left: 16 }]}
          >
            <Ionicons name="close" size={22} color={colors.text} />
          </Pressable>
        </Animated.View>

        {animated && item ? (
          <Animated.View
            pointerEvents="none"
            style={[styles.coverSlot, { width: bookW, height: bookH }, coverScaleStyle]}
          >
            <Animated.View style={[StyleSheet.absoluteFill, styles.cover, coverStyle]}>
              <Animated.View style={[StyleSheet.absoluteFill, frontStyle]}>
                <CoverFace book={item.books} width={bookW} height={bookH} finished={isFinished(item)} onLoan={item.on_loan} />
                {fromSpine ? (
                  <Animated.View
                    style={[StyleSheet.absoluteFill, { backgroundColor: bookLook(item.books, spineTheme).cloth }, spineStyle]}
                  />
                ) : null}
              </Animated.View>
              <Animated.View
                style={[StyleSheet.absoluteFill, styles.inside, { borderColor: bookLook(item.books, spineTheme).cloth }, insideStyle]}
              />
            </Animated.View>
          </Animated.View>
        ) : null}
        {opening ? (
          <Pressable
            testID="skip-opening"
            style={StyleSheet.absoluteFill}
            onPress={skipOpening}
            accessibilityRole="button"
            accessibilityLabel="Skip to the open book"
          />
        ) : null}
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  backdrop: { backgroundColor: '#0B1310' },
  book: {
    position: 'absolute',
    backgroundColor: colors.background,
    shadowColor: '#000',
    shadowOpacity: 0.3,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 8 },
    elevation: 12,
  },
  page: { flex: 1 },
  coverSlot: { position: 'absolute', left: 0, top: 0, transformOrigin: 'left top' },
  // The cover hinges on its left edge, like the spine of a real book.
  cover: { transformOrigin: 'left center' },
  // Endpaper, framed by the cover cloth folded over its edges.
  inside: { backgroundColor: '#EEF0EA', borderWidth: 5, borderRadius: 4 },
  spreadStatus: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  // Top right of the right-hand page.
  spreadClose: { top: 24, right: 24 },
  close: {
    position: 'absolute',
    width: 36,
    height: 36,
    borderRadius: radius.round,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
});
