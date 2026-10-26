import { Stack, usePathname, type ErrorBoundaryProps } from 'expo-router';
import { useEffect } from 'react';
import { Platform, Text, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';

import { InstallHint } from '../components/InstallHint';
import { useNavLayout } from '../components/nav/navItems';
import { PageFade } from '../components/nav/PageFade';
import { SignInGate } from '../components/SignInGate';
import { WebSidebar } from '../components/nav/WebSidebar';
import { Button } from '../components/Button';
import { colors, serif } from '../components/theme';
import { AuthProvider } from '../lib/auth';
import { installErrorHandlers, reportError, setErrorScreen } from '../lib/errorLog';
import { useSlashToSearch } from '../lib/searchShortcut';
import { SpineThemeProvider } from '../lib/spineTheme';

installErrorHandlers();

/** Pages that draw their own full-window layout, without the sidebar. */
const NO_SIDEBAR = ['/sign-in', '/auth/callback'];

/** Shown when a page fails to draw. The crash goes to the admin dashboard's error log. */
export function ErrorBoundary({ error, retry }: ErrorBoundaryProps) {
  useEffect(() => reportError(error, 'crash'), [error]);
  return (
    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12, padding: 24, backgroundColor: colors.background }}>
      <Text style={{ fontSize: 20, fontWeight: '700', color: colors.text }}>Something went wrong</Text>
      <Text style={{ fontSize: 15, color: colors.muted, textAlign: 'center', maxWidth: 420 }}>
        This page hit a problem and couldn’t open. It’s been reported. Try again, or go back.
      </Text>
      <Button title="Try again" onPress={() => void retry()} />
    </View>
  );
}

export default function RootLayout() {
  const layout = useNavLayout();
  const pathname = usePathname();
  useEffect(() => setErrorScreen(pathname), [pathname]);
  // On wide web screens the sidebar sits beside every page, so it stays when a friend or a book opens.
  const sidebar = layout !== 'phone' && !NO_SIDEBAR.some((p) => pathname.startsWith(p));
  useSlashToSearch(sidebar);
  return (
    <AuthProvider>
      <SpineThemeProvider>
        <StatusBar style="dark" />
        <SignInGate />
        <InstallHint />
        <View style={{ flex: 1, flexDirection: 'row' }}>
          {sidebar ? <WebSidebar compact={layout === 'rail'} /> : null}
          <View style={{ flex: 1 }}>
            <Stack
              // Browsers have no page animation of their own, so pages fade in rather than snapping.
              screenLayout={Platform.OS === 'web' ? (props) => <PageFade {...props} /> : undefined}
              screenOptions={{
                headerTintColor: colors.primary,
                headerStyle: { backgroundColor: colors.background },
                // The same dark serif titles as the tab pages; the arrow keeps the brown tint.
                headerTitleStyle: { fontFamily: serif, fontSize: 20, fontWeight: '600', color: colors.text },
                contentStyle: { backgroundColor: colors.background },
                // A plain back arrow. iOS otherwise labels it with the previous route's name, which for
                // screens pushed from the tabs is the "(tabs)" group.
                headerBackButtonDisplayMode: 'minimal',
                // Android otherwise rises pages up from the bottom; slide them in from the side like iOS,
                // so the back arrow and swipe back feel the same on both.
                animation: Platform.OS === 'android' ? 'ios_from_right' : 'default',
              }}
            >
              <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
              <Stack.Screen name="sign-in" options={{ title: 'Sign in', presentation: 'modal' }} />
              <Stack.Screen name="auth/callback" options={{ title: 'Confirm email' }} />
              <Stack.Screen name="work/[key]" options={{ title: 'Editions' }} />
              <Stack.Screen name="book/[isbn]" options={{ title: 'Book' }} />
              <Stack.Screen name="friend/[id]" options={{ title: 'Friend' }} />
              <Stack.Screen name="bulk-add" options={{ title: 'Bulk add' }} />
              <Stack.Screen name="club/[id]" options={{ title: 'Book club' }} />
              <Stack.Screen name="invite/[id]" options={{ title: 'Friend invite' }} />
              <Stack.Screen name="add-book" options={{ title: 'Add a book' }} />
              <Stack.Screen name="plus" options={{ title: 'Plus' }} />
              <Stack.Screen name="import" options={{ title: 'Import' }} />
              <Stack.Screen name="legal/[page]" options={{ title: '' }} />
              {/* The admin dashboard. Each page checks that the viewer is an admin. */}
              <Stack.Screen name="admin/index" options={{ title: 'Admin' }} />
              <Stack.Screen name="admin/users/index" options={{ title: 'Users' }} />
              <Stack.Screen name="admin/users/[id]" options={{ title: 'User' }} />
              <Stack.Screen name="admin/clubs/index" options={{ title: 'Book clubs' }} />
              <Stack.Screen name="admin/clubs/[id]" options={{ title: 'Book club' }} />
              <Stack.Screen name="admin/errors" options={{ title: 'Error log' }} />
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
      </SpineThemeProvider>
    </AuthProvider>
  );
}
