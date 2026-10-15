import { Stack, usePathname } from 'expo-router';
import { View } from 'react-native';
import { StatusBar } from 'expo-status-bar';

import { InstallHint } from '../components/InstallHint';
import { useNavLayout } from '../components/nav/navItems';
import { WebSidebar } from '../components/nav/WebSidebar';
import { colors } from '../components/theme';
import { AuthProvider } from '../lib/auth';

/** Pages that draw their own full-window layout, without the sidebar. */
const NO_SIDEBAR = ['/sign-in', '/auth/callback'];

export default function RootLayout() {
  const layout = useNavLayout();
  const pathname = usePathname();
  // On wide web screens the sidebar sits beside every page, so it stays when a friend or a book opens.
  const sidebar = layout !== 'phone' && !NO_SIDEBAR.some((p) => pathname.startsWith(p));
  return (
    <AuthProvider>
      <StatusBar style="dark" />
      <InstallHint />
      <View style={{ flex: 1, flexDirection: 'row' }}>
        {sidebar ? <WebSidebar compact={layout === 'rail'} /> : null}
        <View style={{ flex: 1 }}>
          <Stack
            screenOptions={{
              headerTintColor: colors.primary,
              headerStyle: { backgroundColor: colors.background },
              contentStyle: { backgroundColor: colors.background },
              // A plain back arrow. iOS otherwise labels it with the previous route's name, which for
              // screens pushed from the tabs is the "(tabs)" group.
              headerBackButtonDisplayMode: 'minimal',
            }}
          >
            <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
            <Stack.Screen name="sign-in" options={{ title: 'Sign in', presentation: 'modal' }} />
            <Stack.Screen name="auth/callback" options={{ title: 'Confirm email' }} />
            <Stack.Screen name="work/[key]" options={{ title: 'Editions' }} />
            <Stack.Screen name="book/[isbn]" options={{ title: 'Book' }} />
            <Stack.Screen name="friend/[id]" options={{ title: 'Friend' }} />
            <Stack.Screen name="bulk-add" options={{ title: 'Bulk add' }} />
            {/* Draws its own open-the-book animation over the shelf it came from. */}
            <Stack.Screen
              name="shelf/[id]"
              options={{
                presentation: 'transparentModal',
                animation: 'none',
                headerShown: false,
                contentStyle: { backgroundColor: 'transparent' },
              }}
            />
          </Stack>
        </View>
      </View>
    </AuthProvider>
  );
}
