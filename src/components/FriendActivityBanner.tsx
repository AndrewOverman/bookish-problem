import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AccessibilityInfo,
  Animated,
  AppState,
  Image,
  PanResponder,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';

import { useAuth } from '../lib/auth';
import { describeCard, takeFriendActivity, toActivityCards, type ActivityCard } from '../lib/friendActivity';
import { colors, serif } from './theme';

/** How long each card stays up before the next one (or the banner leaves). */
export const CARD_MS = 5000;
/** Wait this long after the app opens, so the banner doesn't land mid-launch. */
export const SHOW_DELAY_MS = 1000;
/** While the app is open, look for news this often. */
export const POLL_MS = 60 * 1000;

/**
 * Friends' news since the user last looked, checked when the app opens, whenever it comes
 * back to the front, and every minute while it's open. Each check marks the news seen, so
 * it shows only once.
 */
export function useFriendActivity(userId: string | undefined) {
  // Kept with the user it belongs to, so signing out or switching accounts drops it.
  const [news, setNews] = useState<{ userId: string; cards: ActivityCard[] } | null>(null);
  // Checking while a banner is up would mark news seen that has nowhere to show.
  const showing = useRef(false);
  useEffect(() => {
    showing.current = news !== null && news.userId === userId;
  }, [news, userId]);

  useEffect(() => {
    if (!userId) return;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const check = () => {
      clearTimeout(timer);
      timer = setTimeout(async () => {
        if (showing.current) return;
        const events = await takeFriendActivity();
        if (!cancelled && events.length > 0) setNews({ userId, cards: toActivityCards(events) });
      }, SHOW_DELAY_MS);
    };
    check();

    let away = false;
    const sub = AppState.addEventListener('change', (state) => {
      if (state !== 'active') {
        away = true;
        return;
      }
      if (away) check();
      away = false;
    });
    const poll = setInterval(() => {
      if (!away) check();
    }, POLL_MS);
    return () => {
      cancelled = true;
      clearTimeout(timer);
      clearInterval(poll);
      sub.remove();
    };
  }, [userId]);

  const dismiss = useCallback(() => setNews(null), []);
  return { cards: news && news.userId === userId ? news.cards : [], dismiss };
}

type Placement = { bottom: number; left: number; right: number; maxWidth?: number };

/** The banner for the signed-in user, placed over the tabs. Renders nothing without news. */
export function FriendActivityBanner(placement: Placement) {
  const { session } = useAuth();
  const { cards, dismiss } = useFriendActivity(session?.user.id);
  if (cards.length === 0) return null;
  return (
    <View
      pointerEvents="box-none"
      style={[styles.anchor, { bottom: placement.bottom, left: placement.left, right: placement.right }]}
    >
      <ActivityBanner
        cards={cards}
        onDone={dismiss}
        style={placement.maxWidth ? { maxWidth: placement.maxWidth } : undefined}
      />
    </View>
  );
}

function openCard(card: ActivityCard) {
  if (card.type === 'more') router.push('/friends');
  else router.push({ pathname: '/shelf/[id]', params: { id: card.userBookId } });
}

type Props = {
  cards: ActivityCard[];
  onDone: () => void;
  onOpen?: (card: ActivityCard) => void;
  style?: { maxWidth: number };
};

/**
 * A temporary card at the bottom of the screen: "Maya finished The Hobbit". Shows one
 * card at a time for a few seconds each, then slides away. Pressing or hovering pauses
 * it; × or a swipe down closes it; tapping opens the friend's copy of the book.
 */
export function ActivityBanner({ cards, onDone, onOpen = openCard, style }: Props) {
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const [reduceMotion, setReduceMotion] = useState(false);
  const [shown] = useState(() => new Animated.Value(0));
  const [leaving, setLeaving] = useState(false);
  const card = cards[Math.min(index, cards.length - 1)];

  useEffect(() => {
    AccessibilityInfo.isReduceMotionEnabled?.()
      .then(setReduceMotion)
      .catch(() => {});
  }, []);

  useEffect(() => {
    Animated.timing(shown, { toValue: 1, duration: 250, useNativeDriver: Platform.OS !== 'web' }).start();
  }, [shown]);

  const leave = useCallback(() => setLeaving(true), []);

  useEffect(() => {
    if (!leaving) return;
    Animated.timing(shown, { toValue: 0, duration: 200, useNativeDriver: Platform.OS !== 'web' }).start(() => onDone());
  }, [leaving, shown, onDone]);

  // Next card after a few seconds, unless the reader is holding or hovering it.
  useEffect(() => {
    if (paused || leaving) return;
    const timer = setTimeout(() => {
      if (index < cards.length - 1) setIndex(index + 1);
      else leave();
    }, CARD_MS);
    return () => clearTimeout(timer);
  }, [index, paused, leaving, cards.length, leave]);

  // iOS VoiceOver has no live regions; announce each card there instead.
  useEffect(() => {
    if (Platform.OS === 'ios' && card) AccessibilityInfo.announceForAccessibility(describeCard(card));
  }, [card]);

  const swipe = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponder: (_, g) => g.dy > 8 && Math.abs(g.dy) > Math.abs(g.dx),
        onPanResponderRelease: (_, g) => {
          if (g.dy > 30) leave();
        },
      }),
    [leave],
  );

  if (!card) return null;

  const motion = reduceMotion
    ? { opacity: shown }
    : { opacity: shown, transform: [{ translateY: shown.interpolate({ inputRange: [0, 1], outputRange: [40, 0] }) }] };

  return (
    <Animated.View style={[styles.banner, style, motion]} {...swipe.panHandlers}>
      <Pressable
        onPress={() => {
          onOpen(card);
          leave();
        }}
        onPressIn={() => setPaused(true)}
        onPressOut={() => setPaused(false)}
        onHoverIn={() => setPaused(true)}
        onHoverOut={() => setPaused(false)}
        accessibilityRole="button"
        accessibilityLabel={describeCard(card)}
        accessibilityHint={card.type === 'more' ? 'Opens Friends' : 'Opens their copy of the book'}
        accessibilityLiveRegion="polite"
        style={styles.body}
      >
        <Thumb card={card} />
        <Text style={styles.text} numberOfLines={2}>
          {card.type === 'more' ? (
            <>And {card.count} more from your friends</>
          ) : (
            <>
              <Text style={styles.strong}>{card.friendName}</Text> {card.kind}{' '}
              <Text style={[styles.strong, styles.title]}>{card.bookTitle}</Text>
            </>
          )}
        </Text>
        {cards.length > 1 ? (
          <Text style={styles.count}>
            {index + 1} of {cards.length}
          </Text>
        ) : null}
      </Pressable>
      <Pressable
        onPress={leave}
        accessibilityRole="button"
        accessibilityLabel="Close friend news"
        hitSlop={10}
        style={styles.close}
      >
        <Ionicons name="close" size={18} color={colors.muted} />
      </Pressable>
    </Animated.View>
  );
}

function Thumb({ card }: { card: ActivityCard }) {
  if (card.type === 'event' && card.coverUrl) {
    return <Image source={{ uri: card.coverUrl }} style={styles.cover} accessibilityIgnoresInvertColors />;
  }
  return (
    <View style={[styles.cover, styles.placeholder]}>
      <Ionicons
        name={card.type === 'more' ? 'people' : card.kind === 'finished' ? 'checkmark-circle' : 'book'}
        size={18}
        color={colors.primary}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  anchor: { position: 'absolute', alignItems: 'center' },
  banner: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: 14,
    paddingLeft: 10,
    paddingRight: 6,
    paddingVertical: 8,
    ...Platform.select({
      web: { boxShadow: '0 8px 24px rgba(58, 36, 24, 0.16)' },
      default: {
        shadowColor: colors.ink,
        shadowOpacity: 0.16,
        shadowRadius: 16,
        shadowOffset: { width: 0, height: 6 },
        elevation: 6,
      },
    }),
  },
  body: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10 },
  cover: { width: 32, height: 46, borderRadius: 3, backgroundColor: colors.tint },
  placeholder: { alignItems: 'center', justifyContent: 'center' },
  text: { flex: 1, fontSize: 14, lineHeight: 19, color: colors.text },
  strong: { fontWeight: '700' },
  title: { fontFamily: serif },
  count: { fontSize: 12, color: colors.muted },
  close: { padding: 6 },
});
