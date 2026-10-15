import { useEffect, useState, type ReactNode } from 'react';
import type { StyleProp, ViewStyle } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

import type { StatusFilterValue } from '../../lib/statuses';

/** How far the books slide while they fade, in points. */
export const SWITCH_SLIDE = 24;
/** Each half of a switch: the old books slide out, then the new ones slide in. */
export const SWITCH_HALF_MS = 110;

export type ShelfSwitch = {
  /** The chip that is highlighted; it changes as soon as it's tapped. */
  filter: StatusFilterValue;
  /** The status whose books are on the shelves; it changes once the old books have slid away. */
  shown: StatusFilterValue;
  /** Picks a status. direction is +1 for a chip to the right of the current one, -1 for one to the left. */
  select: (next: StatusFilterValue, direction?: number) => void;
  offset: SharedValue<number>;
  opacity: SharedValue<number>;
};

/**
 * Switching status chips: the books fade and slide away from the tapped chip, then the new
 * ones fade and slide in from its side. With reduce motion turned on the books just swap.
 */
export function useShelfSwitch(): ShelfSwitch {
  const reduceMotion = useReducedMotion();
  const [filter, setFilter] = useState<StatusFilterValue>('all');
  // seq makes every arrival animate, even when quick taps land back on the status already shown.
  const [arrival, setArrival] = useState({ value: 'all' as StatusFilterValue, direction: 0, seq: 0 });
  const offset = useSharedValue(0);
  const opacity = useSharedValue(1);

  useEffect(() => {
    if (arrival.seq === 0) return;
    const into = { duration: SWITCH_HALF_MS, easing: Easing.out(Easing.quad) };
    offset.set(arrival.direction * SWITCH_SLIDE);
    offset.set(withTiming(0, into));
    opacity.set(withTiming(1, into));
  }, [arrival, offset, opacity]);

  const arrive = (value: StatusFilterValue, direction: number) =>
    setArrival((a) => ({ value, direction, seq: a.seq + 1 }));

  const select = (next: StatusFilterValue, direction = 0) => {
    if (next === filter) return;
    setFilter(next);
    if (reduceMotion) {
      setArrival((a) => ({ ...a, value: next }));
      return;
    }
    const away = { duration: SWITCH_HALF_MS, easing: Easing.in(Easing.quad) };
    offset.set(withTiming(-direction * SWITCH_SLIDE, away));
    // A tap mid-switch cancels this one, so only the latest status arrives.
    opacity.set(
      withTiming(0, away, (finished) => {
        if (finished) scheduleOnRN(arrive, next, direction);
      }),
    );
  };

  return { filter, shown: arrival.value, select, offset, opacity };
}

/**
 * Wraps the books that move when the status changes; the shelves around them stay put.
 * fadeOnly keeps it in place while it fades, for the floating empty message: Safari can leave a
 * faint copy of a sliding see-through card behind, off to its side.
 */
export function ShelfSwitchView({
  switcher,
  style,
  fadeOnly = false,
  children,
}: {
  switcher: ShelfSwitch;
  style?: StyleProp<ViewStyle>;
  fadeOnly?: boolean;
  children: ReactNode;
}) {
  const { offset, opacity } = switcher;
  const moving = useAnimatedStyle(() =>
    fadeOnly ? { opacity: opacity.get() } : { opacity: opacity.get(), transform: [{ translateX: offset.get() }] },
  );
  return <Animated.View style={[style, moving]}>{children}</Animated.View>;
}
