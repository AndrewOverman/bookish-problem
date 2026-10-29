import Ionicons from '@expo/vector-icons/Ionicons';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Bookshelf } from '../../components/bookshelf/Bookshelf';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { DetailHeader, Page, useDetailNav, useIsWide, type ParentPage } from '../../components/layout';
import { SupporterBadge } from '../../components/PlusUpsell';
import { ShelfList } from '../../components/ShelfList';
import { colors, typeScale, ui } from '../../components/theme';
import { useAuth } from '../../lib/auth';
import { getProfile, listFriendships, removeFriendship } from '../../lib/friends';
import { useSupporterBadge } from '../../lib/plus';
import { useShelfDisplay } from '../../lib/preferences';
import type { Profile, Shelf } from '../../lib/types';
import { useShelf } from '../../lib/useShelf';

/** A friend's library and wishlist, read-only. Row Level Security only returns rows for accepted friends. */
/** Where the back button goes after opening a friend from a link. */
const FRIENDS: ParentPage = { label: 'Friends', href: '/friends' };

export default function FriendScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [profile, setProfile] = useState<Profile | null>(null);
  const [shelf, setShelf] = useState<Shelf>('library');
  const { items, loading, error, reload } = useShelf(id, shelf);
  // Friends' shelves are drawn the way the viewer likes their own.
  const { session } = useAuth();
  const { display } = useShelfDisplay(session?.user.id);
  const wide = useIsWide();
  useDetailNav(FRIENDS);
  const badge = useSupporterBadge(id);

  useEffect(() => {
    getProfile(id).then(setProfile);
  }, [id]);

  const name = profile ? profile.display_name || `@${profile.username}` : 'Friend';
  const removal = useRemoveFriend(session?.user.id, id);

  const removeButton = removal.friendshipId ? (
    <Pressable
      onPress={removal.ask}
      accessibilityRole="button"
      accessibilityLabel={`Remove ${name} as a friend`}
      hitSlop={8}
      style={[styles.remove, wide && styles.wideRemove]}
    >
      <Ionicons name="person-remove-outline" size={wide ? 18 : 22} color={colors.primary} />
      {wide ? <Text style={styles.removeText}>Remove friend</Text> : null}
    </Pressable>
  ) : null;

  return (
    <View style={ui.screen}>
      {/* Phones keep the button in the navigation bar; wide screens put it beside the page title. */}
      <Stack.Screen options={{ title: name, headerRight: wide || !removeButton ? undefined : () => removeButton }} />
      {wide ? (
        <Page width="wide">
          <DetailHeader
            title={name}
            subtitle={profile?.display_name ? `@${profile.username}` : null}
            right={removeButton}
            parent={FRIENDS}
          />
        </Page>
      ) : null}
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
      <ConfirmDialog
        visible={removal.confirming}
        title={`Remove ${name}?`}
        message="You'll stop seeing each other's libraries, wishlists and reading activity. Either of you can send a new friend request later."
        confirmLabel="Remove"
        busy={removal.busy}
        error={removal.error}
        onCancel={removal.cancel}
        onConfirm={removal.confirm}
      />
    </View>
  );
}

/** The friendship with this person, and a confirmed way to end it that returns to Friends. */
function useRemoveFriend(userId: string | undefined, friendId: string) {
  const [friendshipId, setFriendshipId] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!userId) return;
    let live = true;
    listFriendships(userId)
      .then((rows) => {
        const row = rows.find((r) => r.friend.id === friendId && r.status === 'accepted');
        if (live) setFriendshipId(row?.id ?? null);
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [userId, friendId]);

  return {
    friendshipId,
    confirming,
    busy,
    error,
    ask: () => setConfirming(true),
    cancel: () => {
      setConfirming(false);
      setError(null);
    },
    confirm: async () => {
      if (!friendshipId) return;
      setBusy(true);
      setError(null);
      try {
        await removeFriendship(friendshipId);
        setConfirming(false);
        router.navigate('/friends');
      } catch {
        setError("Couldn't remove this friend. Check your connection and try again.");
      } finally {
        setBusy(false);
      }
    },
  };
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
  remove: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12, minHeight: 44 },
  wideRemove: { paddingHorizontal: 0 },
  removeText: { color: colors.primary, fontWeight: '600', fontSize: typeScale.body },
  badge: { justifyContent: 'center', paddingHorizontal: 12 },
});
