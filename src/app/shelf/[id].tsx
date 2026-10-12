import Ionicons from '@expo/vector-icons/Ionicons';
import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  BackHandler,
  Pressable,
  ScrollView,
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
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { scheduleOnRN } from 'react-native-worklets';

import { CopyDetails } from '../../components/bookshelf/CopyDetails';
import { CoverFace } from '../../components/bookshelf/BookFaces';
import { bookLook } from '../../components/bookshelf/bookLook';
import { colors, ui } from '../../components/theme';
import { useAuth } from '../../lib/auth';
import { getUserBook } from '../../lib/collection';
import { getProfile } from '../../lib/friends';
import { peekUserBook, type Rect } from '../../lib/openBook';
import type { UserBook } from '../../lib/types';

// Animation timeline, as fractions of `progress`:
// 0 → LIFTED   the book leaves the shelf and turns to face you, centred on screen
// LIFTED → OPENED   the front cover swings open on its hinge
// GROW → 1     the open page grows to fill the screen and the details fade in
const LIFTED = 0.3;
const OPENED = 0.65;
const GROW = 0.6;
const OPEN_MS = 1000;
const CLOSE_MS = 700;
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
  const { width: W, height: H } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const reduceMotion = useReducedMotion();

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
        (e) => setError(e instanceof Error ? e.message : String(e)),
      ),
    [id],
  );

  useEffect(() => {
    reload();
  }, [reload]);

  const ownerId = item?.user_id;
  const isOwner = !!session && ownerId === session.user.id;
  useEffect(() => {
    if (!ownerId || isOwner) return;
    getProfile(ownerId).then((p) => setOwnerName(p ? p.display_name || `@${p.username}` : null));
  }, [ownerId, isOwner]);

  useEffect(() => {
    if (animated) progress.set(withTiming(1, { duration: OPEN_MS, easing: Easing.inOut(Easing.cubic) }));
  }, [animated, progress]);

  const close = useCallback(() => {
    if (closing.current) return;
    closing.current = true;
    const leave = () => (router.canGoBack() ? router.back() : router.replace('/'));
    if (!animated) return leave();
    // Play the opening in reverse so the book goes back onto the shelf.
    progress.set(
      withTiming(0, { duration: CLOSE_MS, easing: Easing.inOut(Easing.cubic) }, (finished) => {
        if (finished) scheduleOnRN(leave);
      }),
    );
  }, [animated, progress]);

  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      close();
      return true;
    });
    return () => sub.remove();
  }, [close]);

  // Where the closed book sits once it's lifted off the shelf: a cover-shaped book, centred.
  const bookH = Math.min(Math.min(W * 0.56, 260) * 1.5, H * 0.6);
  const bookW = bookH / 1.5;
  const mid = { x: (W - bookW) / 2, y: (H - bookH) / 2 };
  const start = origin ?? { x: 0, y: 0, width: W, height: H };

  const backdropStyle = useAnimatedStyle(() => ({
    opacity: interpolate(progress.value, [0, LIFTED], [0, 0.55], clamp),
  }));

  const bookStyle = useAnimatedStyle(() => {
    const p = progress.value;
    const steps = [0, LIFTED, GROW, 1];
    return {
      left: interpolate(p, steps, [start.x, mid.x, mid.x, 0], clamp),
      top: interpolate(p, steps, [start.y, mid.y, mid.y, 0], clamp),
      width: interpolate(p, steps, [start.width, bookW, bookW, W], clamp),
      height: interpolate(p, steps, [start.height, bookH, bookH, H], clamp),
      borderRadius: interpolate(p, [GROW, 1], [4, 0], clamp),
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
      opacity: interpolate(p, [OPENED - 0.06, OPENED], [1, 0], clamp),
      transform: [{ perspective: 1400 }, { rotateY: `${interpolate(p, [LIFTED, OPENED], [0, -180], clamp)}deg` }],
    };
  });

  // Coming off a spine, the book shows its cloth until it has turned to face you.
  const spineStyle = useAnimatedStyle(() => ({
    opacity: interpolate(progress.value, [LIFTED * 0.6, LIFTED], [1, 0], clamp),
  }));

  const contentStyle = useAnimatedStyle(() => ({
    opacity: interpolate(progress.value, [0.72, 1], [0, 1], clamp),
  }));

  return (
    <View style={StyleSheet.absoluteFill}>
      <Animated.View style={[StyleSheet.absoluteFill, styles.backdrop, backdropStyle]} />
      <Animated.View style={[styles.book, bookStyle]}>
        <Animated.View style={[StyleSheet.absoluteFill, contentStyle]}>
          <ScrollView
            style={styles.page}
            contentContainerStyle={[ui.content, { paddingTop: insets.top + 64, paddingBottom: insets.bottom + 32 }]}
          >
            {item ? (
              <CopyDetails item={item} ownerName={ownerName} editable={isOwner} onChanged={reload} />
            ) : error ? (
              <Text style={ui.empty}>{error}</Text>
            ) : (
              <ActivityIndicator style={{ marginTop: 32 }} color={colors.primary} />
            )}
          </ScrollView>
          <Pressable
            onPress={close}
            accessibilityRole="button"
            accessibilityLabel="Close book"
            hitSlop={12}
            style={[styles.close, { top: insets.top + 12 }]}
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
              <CoverFace book={item.books} width={bookW} height={bookH} />
              {fromSpine ? (
                <Animated.View
                  style={[StyleSheet.absoluteFill, { backgroundColor: bookLook(item.books).cloth }, spineStyle]}
                />
              ) : null}
            </Animated.View>
          </Animated.View>
        ) : null}
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  backdrop: { backgroundColor: '#1A120B' },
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
  cover: { transformOrigin: 'left center', backfaceVisibility: 'hidden' },
  close: {
    position: 'absolute',
    left: 16,
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
});
