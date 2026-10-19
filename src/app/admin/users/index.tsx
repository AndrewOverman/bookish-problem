import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { StyleSheet, Text, TextInput } from 'react-native';

import { AdminPage, Chips, DataTable, PersonCell, UserBadges } from '../../../components/admin/AdminUI';
import { useAdminData } from '../../../components/admin/useAdminData';
import { colors, ui } from '../../../components/theme';
import {
  adminUserName,
  filterUsers,
  listUsers,
  shortDate,
  timeAgo,
  type UserFilter,
  type UserSort,
} from '../../../lib/admin';
import { formatCount } from '../../../lib/stats';

const FILTERS: { value: UserFilter; title: string }[] = [
  { value: 'all', title: 'Everyone' },
  { value: 'active', title: 'Active this month' },
  { value: 'unconfirmed', title: 'Unconfirmed' },
  { value: 'suspended', title: 'Suspended' },
  { value: 'admins', title: 'Admins' },
];

const SORTS: { value: UserSort; title: string }[] = [
  { value: 'newest', title: 'Newest' },
  { value: 'last_seen', title: 'Last seen' },
  { value: 'library', title: 'Biggest library' },
  { value: 'read', title: 'Most read' },
  { value: 'name', title: 'Name' },
];

/** Every account, with its numbers. Opening one shows its stats and the controls to manage it. */
export default function AdminUsersScreen() {
  const { data, loading, error, reload } = useAdminData(listUsers);
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<UserFilter>('all');
  const [sort, setSort] = useState<UserSort>('newest');
  const users = useMemo(() => data ?? [], [data]);
  const shown = useMemo(() => filterUsers(users, query, filter, sort), [users, query, filter, sort]);

  return (
    <AdminPage
      title="Users"
      subtitle={data ? `${formatCount(shown.length)} of ${formatCount(users.length)} accounts` : null}
      loading={loading && !data}
      error={error}
      onRefresh={reload}
    >
      <TextInput
        value={query}
        onChangeText={setQuery}
        placeholder="Search by name, username or email"
        placeholderTextColor={colors.muted}
        autoCapitalize="none"
        autoCorrect={false}
        accessibilityLabel="Search users"
        style={ui.input}
      />
      <Chips label="Show" options={FILTERS} selected={filter} onSelect={setFilter} />
      <Chips label="Sort" options={SORTS} selected={sort} onSelect={setSort} />
      {data ? (
        <DataTable
          rows={shown}
          rowKey={(u) => u.id}
          empty={users.length ? 'Nobody matches.' : 'No accounts yet.'}
          onRowPress={(u) => router.push(`/admin/users/${u.id}`)}
          rowLabel={(u) => `${adminUserName(u)}, ${u.email ?? ''}`}
          columns={[
            { title: 'User', render: (u) => <PersonCell name={adminUserName(u)} detail={u.email} avatarUrl={u.avatar_url} /> },
            { title: 'Status', width: 130, render: (u) => <UserBadges user={u} /> },
            { title: 'Joined', width: 110, render: (u) => shortDate(u.created_at) },
            { title: 'Last seen', width: 110, render: (u) => timeAgo(u.last_sign_in_at) },
            { title: 'Library', width: 80, align: 'right', render: (u) => formatCount(u.library_count) },
            { title: 'Read', width: 70, align: 'right', render: (u) => formatCount(u.read_count) },
            { title: 'Wishlist', width: 90, align: 'right', render: (u) => formatCount(u.wishlist_count) },
            { title: 'Friends', width: 80, align: 'right', render: (u) => formatCount(u.friends_count) },
            { title: 'Clubs', width: 70, align: 'right', render: (u) => formatCount(u.clubs_count) },
            {
              title: 'Errors',
              width: 80,
              align: 'right',
              render: (u) => (
                <Text style={[styles.num, u.errors_7d > 0 && { color: colors.danger, fontWeight: '700' }]}>{formatCount(u.errors_7d)}</Text>
              ),
            },
          ]}
        />
      ) : null}
      <Text style={styles.note}>Errors are from the last 7 days.</Text>
    </AdminPage>
  );
}

const styles = StyleSheet.create({
  num: { fontSize: 14, color: colors.text, fontVariant: ['tabular-nums'], textAlign: 'right' },
  note: { fontSize: 13, color: colors.muted },
});
