import { router } from 'expo-router';
import { StyleSheet, Text, View } from 'react-native';

import { colors } from './theme';

/** "Can't find your edition? Add it yourself", under search results and editions. */
export function AddYourselfLink({ what = 'edition' }: { what?: 'book' | 'edition' }) {
  return (
    <View style={styles.wrap}>
      <Text style={styles.text}>
        Can’t find your {what}?{' '}
        <Text style={styles.link} accessibilityRole="link" onPress={() => router.push('/add-book')}>
          Add it yourself
        </Text>
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { paddingHorizontal: 12, paddingTop: 16, paddingBottom: 32 },
  text: { fontSize: 15, color: colors.muted },
  link: { color: colors.primary, fontWeight: '600' },
});
