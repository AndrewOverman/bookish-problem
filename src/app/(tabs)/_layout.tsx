import Ionicons from '@expo/vector-icons/Ionicons';
import { Link } from 'expo-router';
import { Tabs } from 'expo-router/js-tabs';
import { useState } from 'react';
import { Pressable, View } from 'react-native';

import { FriendActivityBanner } from '../../components/FriendActivityBanner';
import { PhoneTabBar } from '../../components/nav/PhoneTabBar';
import { NAV_ITEMS, useNavLayout } from '../../components/nav/navItems';
import { RAIL_WIDTH, SIDEBAR_WIDTH, WebSidebar } from '../../components/nav/WebSidebar';
import { colors, serif } from '../../components/theme';

/** Statistics and Settings, which phones reach from the Library header rather than the tab bar. */
function LibraryHeaderButtons() {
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

export default function TabsLayout() {
  const layout = useNavLayout();
  const wide = layout !== 'phone';
  // The friend news banner floats just above the phone tab bar, so it needs the bar's height.
  const [barHeight, setBarHeight] = useState(0);
  const sidebarWidth = layout === 'rail' ? RAIL_WIDTH : SIDEBAR_WIDTH;

  return (
    <View style={{ flex: 1 }}>
      <Tabs
        tabBar={(props) =>
          wide ? (
            <WebSidebar {...props} compact={layout === 'rail'} />
          ) : (
            <View onLayout={(e) => setBarHeight(e.nativeEvent.layout.height)}>
              <PhoneTabBar {...props} />
            </View>
          )
        }
        screenOptions={{
          tabBarPosition: wide ? 'left' : 'bottom',
          headerStyle: { backgroundColor: colors.background },
          headerTitleStyle: { fontFamily: serif, fontSize: wide ? 24 : 20, fontWeight: '600', color: colors.text },
          headerShadowVisible: !wide,
          sceneStyle: { backgroundColor: colors.background },
        }}
      >
        {NAV_ITEMS.map((item) => (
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
      </Tabs>
      <FriendActivityBanner
        {...(wide
          ? { bottom: 24, left: sidebarWidth + 24, right: 24, maxWidth: 480 }
          : { bottom: barHeight + 8, left: 12, right: 12 })}
      />
    </View>
  );
}
