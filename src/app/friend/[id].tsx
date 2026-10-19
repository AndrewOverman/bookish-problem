import { Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Bookshelf } from '../../components/bookshelf/Bookshelf';
import { Page, useIsWide } from '../../components/layout';
import { SupporterBadge } from '../../components/PlusUpsell';
import { ShelfList } from '../../components/ShelfList';
import { colors, ui } from '../../components/theme';
import { useAuth } from '../../lib/auth';
import { getProfile } from '../../lib/friends';
import { useSupporterBadge } from '../../lib/plus';
import { useShelfDisplay } from '../../lib/preferences';
import type { Profile, Shelf } from '../../lib/types';
import { useShelf } from '../../lib/useShelf';

/** A friend's library and wishlist, read-only. Row Level Security only returns rows for accepted friends. */
export default function FriendScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [profile, setProfile] = useState<Profile | null>(null);
  const [shelf, setShelf] = useState<Shelf>('library');
  const { items, loading, error, reload } = useShelf(id, shelf);
  // Friends' shelves are drawn the way the viewer likes their own.
  const { session } = useAuth();
  const { display } = useShelfDisplay(session?.user.id);
  const wide = useIsWide();
  const badge = useSupporterBadge(id);

  useEffect(() => {
    getProfile(id).then(setProfile);
  }, [id]);

  const name = profile ? profile.display_name || `@${profile.username}` : 'Friend';

  return (
    <View style={ui.screen}>
      <Stack.Screen options={{ title: name }} />
      <View style={styles.tabBar}>
        <Page width="wide" style={styles.tabs}>
          {(['library', 'wishlist'] as Shelf[]).map((s) => (
            <Pressable
              key={s}
              accessibilityRole="tab"
              accessibilityState={{ selected: shelf === s }}
              onPress={() => setShelf(s)}
              style={[styles.tab, wide && styles.wideTab, shelf === s && styles.tabActive]}
            >
              <Text style={[ui.body, shelf === s && { color: colors.primary, fontWeight: '700' }]}>
                {s === 'library' ? 'Library' : 'Wishlist'}
              </Text>
            </Pressable>
          ))}
          {badge ? (
            <View style={styles.badge}>
              <SupporterBadge badge={badge} />
            </View>
          ) : null}
        </Page>
      </View>
      {error ? (
        <Text style={ui.empty}>{error}</Text>
      ) : shelf === 'library' ? (
        <Page width="wide" style={[styles.shelf, wide && styles.wideShelf]}>
          <Bookshelf
            items={items}
            loading={loading}
            onRefresh={reload}
            display={display}
            showStatusFilter
            statusOwner={{ id, editable: false }}
            fitContent={wide}
            emptyText={`${name} hasn't added any books yet.`}
          />
        </Page>
      ) : (
        <ShelfList items={items} loading={loading} onRefresh={reload} readOnly emptyText={`${name}'s wishlist is empty.`} />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  tabBar: { borderBottomWidth: 1, borderBottomColor: colors.border },
  tabs: { flexDirection: 'row' },
  tab: { flex: 1, alignItems: 'center', paddingVertical: 12 },
  // On wide screens the tabs sit at the left edge of the content instead of splitting the full width.
  wideTab: { flexGrow: 0, flexShrink: 0, flexBasis: 'auto', paddingHorizontal: 20, marginBottom: -1 },
  shelf: { flex: 1 },
  wideShelf: { paddingTop: 24, paddingBottom: 32 },
  tabActive: { borderBottomWidth: 2, borderBottomColor: colors.primary },
  badge: { justifyContent: 'center', paddingHorizontal: 12 },
});
