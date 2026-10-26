import Ionicons from '@expo/vector-icons/Ionicons';
import { Link, router, useNavigation } from 'expo-router';
import { Tabs } from 'expo-router/js-tabs';
import { useState } from 'react';
import { Easing, Pressable, View } from 'react-native';
import { useReducedMotion } from 'react-native-reanimated';

import { FriendActivityBanner } from '../../components/FriendActivityBanner';
import { PhoneTabBar } from '../../components/nav/PhoneTabBar';
import { NAV_ITEMS, useNavLayout } from '../../components/nav/navItems';
import { colors, fonts, typeScale } from '../../components/theme';
import { useAuth } from '../../lib/auth';

/** Statistics and Settings, which phones reach from the Library header rather than the tab bar. */
function LibraryHeaderButtons() {
  // Both need an account, so signed-out visitors just see the sign-in prompt.
  if (!useAuth().session) return null;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, paddingRight: 8 }}>
      <Link href="/stats" asChild>
        <Pressable accessibilityLabel="Statistics" hitSlop={8} style={{ paddingHorizontal: 8 }}>
          <Ionicons name="stats-chart-outline" size={22} color={colors.primary} />
        </Pressable>
      </Link>
      <Link href="/settings" asChild>
        <Pressable accessibilityLabel="Settings" hitSlop={8} style={{ paddingHorizontal: 8 }}>
          <Ionicons name="settings-outline" size={22} color={colors.primary} />
        </Pressable>
      </Link>
    </View>
  );
}

/**
 * A back arrow for the screens phones open from the Library header, which sit beside the tabs
 * rather than on top of them. Goes back where the user came from, or to the Library.
 */
function PhoneBackButton() {
  const navigation = useNavigation();
  return (
    <Pressable
      onPress={() => (navigation.canGoBack() ? navigation.goBack() : router.navigate('/'))}
      accessibilityRole="button"
      accessibilityLabel="Back"
      hitSlop={8}
      style={{ paddingHorizontal: 12 }}
    >
      <Ionicons name="chevron-back" size={26} color={colors.primary} />
    </Pressable>
  );
}

/** Screens without a tab of their own: Statistics (in the sidebar on wide screens), Settings and Profile. */
const EXTRA_SCREENS = [
  { name: 'stats', title: 'Statistics' },
  { name: 'settings', title: 'Settings' },
  { name: 'profile', title: 'Profile' },
];

export default function TabsLayout() {
  const layout = useNavLayout();
  const wide = layout !== 'phone';
  const reduceMotion = useReducedMotion();
  // The friend news banner floats just above the phone tab bar, so it needs the bar's height.
  const [barHeight, setBarHeight] = useState(0);

  return (
    <View style={{ flex: 1 }}>
      <Tabs
        // Back from Settings or Profile returns to the page they were opened from, not always the Library.
        backBehavior="history"
        tabBar={(props) =>
          // Wide screens have the sidebar instead, drawn by the root layout beside every page.
          wide ? null : (
            <View onLayout={(e) => setBarHeight(e.nativeEvent.layout.height)}>
              <PhoneTabBar {...props} />
            </View>
          )
        }
        screenOptions={{
          tabBarPosition: wide ? 'left' : 'bottom',
          headerStyle: { backgroundColor: colors.background },
          headerTitleStyle: { ...fonts.title, fontSize: wide ? typeScale.page : typeScale.section, color: colors.text },
          headerShadowVisible: !wide,
          sceneStyle: { backgroundColor: colors.background },
          // Cross-fade between pages (and back from Settings, Statistics or Profile) instead of a jump cut.
          ...(reduceMotion
            ? { animation: 'none' }
            : {
                animation: 'fade',
                transitionSpec: { animation: 'timing', config: { duration: 200, easing: Easing.out(Easing.quad) } },
              }),
        }}
      >
        {NAV_ITEMS.filter((item) => item.name !== 'stats').map((item) => (
          <Tabs.Screen
            key={item.name}
            name={item.name}
            options={{
              title: item.title,
              // Phones reach Statistics and Settings from the Library header; the web sidebar lists both.
              headerRight: item.name === 'index' && !wide ? () => <LibraryHeaderButtons /> : undefined,
            }}
          />
        ))}
        {EXTRA_SCREENS.map((screen) => (
          <Tabs.Screen
            key={screen.name}
            name={screen.name}
            options={{ title: screen.title, headerLeft: wide ? undefined : () => <PhoneBackButton /> }}
          />
        ))}
      </Tabs>
      <FriendActivityBanner
        {...(wide
          ? { bottom: 24, left: 24, right: 24, maxWidth: 480 }
          : { bottom: barHeight + 8, left: 12, right: 12 })}
      />
    </View>
  );
}
