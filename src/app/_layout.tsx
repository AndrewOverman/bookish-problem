import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';

import { InstallHint } from '../components/InstallHint';
import { colors } from '../components/theme';
import { AuthProvider } from '../lib/auth';

export default function RootLayout() {
  return (
    <AuthProvider>
      <StatusBar style="dark" />
      <InstallHint />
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
        <Stack.Screen name="settings" options={{ title: 'Settings' }} />
        <Stack.Screen name="bulk-add" options={{ title: 'Bulk add' }} />
        <Stack.Screen name="profile" options={{ title: 'Profile' }} />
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
    </AuthProvider>
  );
}
