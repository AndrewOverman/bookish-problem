// Tests never talk to a real Supabase project or the network.
process.env.EXPO_PUBLIC_SUPABASE_URL = 'https://test.supabase.co';
process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY = 'test-anon-key';

jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);

// Icon fonts load through expo-asset, which jest can't resolve from expo-font's folder.
// Draw icons as their name instead.
jest.mock('@expo/vector-icons/Ionicons', () => {
  const { Text } = require('react-native');
  const Icon = ({ name }) => require('react').createElement(Text, null, name);
  return { __esModule: true, default: Icon };
});

// Reanimated and worklets need native code; use their own jest mocks, where animations finish at once.
jest.mock('react-native-worklets', () => require('react-native-worklets/lib/module/mock'));
jest.mock('react-native-reanimated', () => ({
  ...require('react-native-reanimated/mock'),
  useReducedMotion: () => false,
}));

// expo-network needs native code; tests are online unless they say otherwise.
jest.mock('expo-network', () => ({
  useNetworkState: jest.fn(() => ({ type: 'WIFI', isConnected: true, isInternetReachable: true })),
}));

// WebView needs native code; the hCaptcha check that uses it is tested on its own.
jest.mock('react-native-webview', () => {
  const { View } = require('react-native');
  return { WebView: View };
});
