import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';

import { colors } from '../components/theme';
import { AuthProvider } from '../lib/auth';

export default function RootLayout() {
  return (
    <AuthProvider>
      <StatusBar style="dark" />
      <Stack
        screenOptions={{
          headerTintColor: colors.primary,
          headerStyle: { backgroundColor: colors.background },
          contentStyle: { backgroundColor: colors.background },
        }}
      >
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen name="sign-in" options={{ title: 'Sign in', presentation: 'modal' }} />
        <Stack.Screen name="auth/callback" options={{ title: 'Confirm email' }} />
        <Stack.Screen name="work/[key]" options={{ title: 'Editions' }} />
        <Stack.Screen name="book/[isbn]" options={{ title: 'Book' }} />
        <Stack.Screen name="friend/[id]" options={{ title: 'Friend' }} />
      </Stack>
    </AuthProvider>
  );
}
