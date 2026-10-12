import { Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { ShelfList } from '../../components/ShelfList';
import { colors, ui } from '../../components/theme';
import { getProfile } from '../../lib/friends';
import type { Profile, Shelf } from '../../lib/types';
import { useShelf } from '../../lib/useShelf';

/** A friend's library and wishlist, read-only. Row Level Security only returns rows for accepted friends. */
export default function FriendScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [profile, setProfile] = useState<Profile | null>(null);
  const [shelf, setShelf] = useState<Shelf>('library');
  const { items, loading, error, reload } = useShelf(id, shelf);

  useEffect(() => {
    getProfile(id).then(setProfile);
  }, [id]);

  const name = profile ? profile.display_name || `@${profile.username}` : 'Friend';

  return (
    <View style={ui.screen}>
      <Stack.Screen options={{ title: name }} />
      <View style={styles.tabs}>
        {(['library', 'wishlist'] as Shelf[]).map((s) => (
          <Pressable key={s} onPress={() => setShelf(s)} style={[styles.tab, shelf === s && styles.tabActive]}>
            <Text style={[ui.body, shelf === s && { color: colors.primary, fontWeight: '700' }]}>
              {s === 'library' ? 'Library' : 'Wishlist'}
            </Text>
          </Pressable>
        ))}
      </View>
      {error ? (
        <Text style={ui.empty}>{error}</Text>
      ) : (
        <ShelfList
          items={items}
          loading={loading}
          onRefresh={reload}
          readOnly
          showStatusFilter={shelf === 'library'}
          emptyText={shelf === 'library' ? `${name} hasn't added any books yet.` : `${name}'s wishlist is empty.`}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  tabs: { flexDirection: 'row', borderBottomWidth: 1, borderBottomColor: colors.border },
  tab: { flex: 1, alignItems: 'center', paddingVertical: 12 },
  tabActive: { borderBottomWidth: 2, borderBottomColor: colors.primary },
});
