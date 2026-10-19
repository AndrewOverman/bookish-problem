import { forwardRef } from 'react';
import { Platform, ScrollView, type ScrollViewProps } from 'react-native';

/**
 * A scroll view for screens with text boxes. On iPhones it scrolls the focused box above the
 * keyboard instead of letting the keyboard cover it; dragging the page or tapping outside a box
 * closes the keyboard, while taps on buttons still go through.
 */
export const KeyboardScroll = forwardRef<ScrollView, ScrollViewProps>(function KeyboardScroll(props, ref) {
  return (
    <ScrollView
      ref={ref}
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode={Platform.OS === 'ios' ? 'interactive' : 'on-drag'}
      automaticallyAdjustKeyboardInsets
      {...props}
    />
  );
});
