import Ionicons from '@expo/vector-icons/Ionicons';
import { Link } from 'expo-router';
import { Tabs } from 'expo-router/js-tabs';
import { Pressable } from 'react-native';

import { PhoneTabBar } from '../../components/nav/PhoneTabBar';
import { NAV_ITEMS, useNavLayout } from '../../components/nav/navItems';
import { WebSidebar } from '../../components/nav/WebSidebar';
import { colors, serif } from '../../components/theme';

function SettingsButton() {
  return (
    <Link href="/settings" asChild>
      <Pressable accessibilityLabel="Settings" hitSlop={8} style={{ paddingHorizontal: 16 }}>
        <Ionicons name="settings-outline" size={22} color={colors.primary} />
      </Pressable>
    </Link>
  );
}

export default function TabsLayout() {
  const layout = useNavLayout();
  const wide = layout !== 'phone';

  return (
    <Tabs
      tabBar={(props) => (wide ? <WebSidebar {...props} compact={layout === 'rail'} /> : <PhoneTabBar {...props} />)}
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
            // Phones reach Settings from the Library header; the web sidebar has its own entry.
            headerRight: item.name === 'index' && !wide ? () => <SettingsButton /> : undefined,
          }}
        />
      ))}
    </Tabs>
  );
}
