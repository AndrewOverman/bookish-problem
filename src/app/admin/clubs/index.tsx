import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';

import { AdminPage, DataTable } from '../../../components/admin/AdminUI';
import { useAdminData } from '../../../components/admin/useAdminData';
import { colors, ui } from '../../../components/theme';
import { listClubs, shortDate, type AdminClub } from '../../../lib/admin';
import { formatCount } from '../../../lib/stats';

const ownerName = (c: Pick<AdminClub, 'owner_display_name' | 'owner_username'>) =>
  c.owner_display_name?.trim() || (c.owner_username ? `@${c.owner_username}` : 'Unknown');

/** Every book club, what it's reading and how busy it is. Opening one lists its members. */
export default function AdminClubsScreen() {
  const { data, loading, error, reload } = useAdminData(listClubs);
  const [query, setQuery] = useState('');
  const clubs = useMemo(() => data ?? [], [data]);
  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return clubs;
    return clubs.filter((c) => [c.name, c.book_title, c.owner_username, c.owner_display_name].some((v) => v?.toLowerCase().includes(q)));
  }, [clubs, query]);
  const members = clubs.reduce((sum, c) => sum + c.members, 0);

  return (
    <AdminPage
      title="Book clubs"
      subtitle={data ? `${formatCount(clubs.length)} clubs with ${formatCount(members)} members` : null}
      loading={loading && !data}
      error={error}
      onRefresh={reload}
    >
      <TextInput
        value={query}
        onChangeText={setQuery}
        placeholder="Search by club, book or owner"
        placeholderTextColor={colors.muted}
        autoCorrect={false}
        accessibilityLabel="Search clubs"
        style={ui.input}
      />
      {data ? (
        <DataTable
          rows={shown}
          rowKey={(c) => c.id}
          empty={clubs.length ? 'No club matches.' : 'No book clubs yet.'}
          onRowPress={(c) => router.push(`/admin/clubs/${c.id}`)}
          rowLabel={(c) => `${c.name}, ${c.members} members`}
          columns={[
            {
              title: 'Club',
              render: (c) => (
                <View>
                  <Text style={styles.name} numberOfLines={1}>
                    {c.name}
                  </Text>
                  <Text style={styles.detail} numberOfLines={1}>
                    Run by {ownerName(c)}
                  </Text>
                </View>
              ),
            },
            {
              title: 'Reading',
              width: 220,
              render: (c) =>
                c.book_title ? (
                  <View>
                    <Text style={styles.book} numberOfLines={1}>
                      {c.book_title}
                    </Text>
                    <Text style={styles.detail} numberOfLines={1}>
                      {shortDate(c.reading_starts)} to {shortDate(c.reading_ends)}
                    </Text>
                  </View>
                ) : (
                  <Text style={styles.detail}>Nothing yet</Text>
                ),
            },
            { title: 'Members', width: 90, align: 'right', render: (c) => formatCount(c.members) },
            { title: 'Invited', width: 80, align: 'right', render: (c) => formatCount(c.invited) },
            { title: 'Polls', width: 70, align: 'right', render: (c) => formatCount(c.polls) },
            { title: 'Posts', width: 70, align: 'right', render: (c) => formatCount(c.posts) },
            { title: 'Books read', width: 100, align: 'right', render: (c) => formatCount(c.books_read) },
            { title: 'Started', width: 110, render: (c) => shortDate(c.created_at) },
          ]}
        />
      ) : null}
    </AdminPage>
  );
}

const styles = StyleSheet.create({
  name: { fontSize: 14, fontWeight: '600', color: colors.text },
  book: { fontSize: 14, color: colors.text },
  detail: { fontSize: 12, color: colors.muted },
});
