import { router, useLocalSearchParams } from 'expo-router';
import { useCallback } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { AdminPage, Badge, DataTable, PersonCell, SectionTitle, StatTile, Tiles } from '../../../components/admin/AdminUI';
import { useAdminData } from '../../../components/admin/useAdminData';
import { colors, ui } from '../../../components/theme';
import { getClubDetail, shortDate, timeAgo } from '../../../lib/admin';
import { formatCount } from '../../../lib/stats';

const personName = (p: { display_name: string | null; username: string | null }) =>
  p.display_name?.trim() || (p.username ? `@${p.username}` : 'Unknown');

/** One club: its book, its members and invitations with their progress, and what it has read. */
export default function AdminClubScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { data, loading, error, reload } = useAdminData(useCallback(() => getClubDetail(id), [id]));
  const club = data?.club;
  const joined = data?.members.filter((m) => m.status === 'joined') ?? [];
  const checkedIn = joined.filter((m) => m.progress !== null);
  const averageProgress = checkedIn.length
    ? Math.round(checkedIn.reduce((sum, m) => sum + (m.progress ?? 0), 0) / checkedIn.length)
    : null;

  return (
    <AdminPage
      title={club?.name ?? 'Book club'}
      subtitle={club ? `Run by ${personName({ display_name: club.owner_display_name, username: club.owner_username })} since ${shortDate(club.created_at)}` : null}
      loading={loading && !data}
      error={error}
      onRefresh={reload}
    >
      {data && club ? (
        <View style={styles.body}>
          <View style={[ui.card, styles.book]}>
            <Text style={styles.label}>Reading now</Text>
            {club.book_title ? (
              <>
                <Text style={styles.title}>{club.book_title}</Text>
                <Text style={ui.subtitle}>{club.book_authors.join(', ')}</Text>
                <Text style={ui.subtitle}>
                  {shortDate(club.reading_starts)} to {shortDate(club.reading_ends)}
                  {club.meeting_at ? ` · Meeting ${shortDate(club.meeting_at)}` : ''}
                </Text>
              </>
            ) : (
              <Text style={ui.subtitle}>No book chosen yet.</Text>
            )}
          </View>

          <Tiles>
            <StatTile label="Members" value={formatCount(club.members)} detail={`${formatCount(club.invited)} invited`} />
            <StatTile label="Average progress" value={averageProgress === null ? '—' : `${averageProgress}%`} detail={`${checkedIn.length} checked in`} />
            <StatTile label="Polls" value={formatCount(club.polls)} />
            <StatTile label="Posts" value={formatCount(club.posts)} />
            <StatTile label="Books read" value={formatCount(club.books_read)} />
          </Tiles>

          <SectionTitle>Members</SectionTitle>
          <DataTable
            rows={data.members}
            rowKey={(m) => m.user_id}
            onRowPress={(m) => router.push(`/admin/users/${m.user_id}`)}
            rowLabel={(m) => personName(m)}
            columns={[
              { title: 'Member', render: (m) => <PersonCell name={personName(m)} detail={m.username ? `@${m.username}` : null} avatarUrl={m.avatar_url} /> },
              {
                title: 'Role',
                width: 110,
                render: (m) =>
                  m.owner ? <Badge text="Owner" tone="brand" /> : m.status === 'joined' ? <Badge text="Member" /> : <Badge text="Invited" tone="warning" />,
              },
              { title: 'Progress', width: 100, align: 'right', render: (m) => (m.progress === null ? '—' : `${m.progress}%`) },
              { title: 'Posts', width: 80, align: 'right', render: (m) => formatCount(m.posts) },
              { title: 'Since', width: 120, render: (m) => timeAgo(m.since) },
            ]}
          />

          <SectionTitle>Books read before</SectionTitle>
          <DataTable
            rows={data.past_books}
            rowKey={(b) => `${b.title}-${b.reading_ends}`}
            empty="This is the club’s first book."
            columns={[
              {
                title: 'Book',
                render: (b) => (
                  <View>
                    <Text style={styles.bookTitle} numberOfLines={1}>
                      {b.title}
                    </Text>
                    <Text style={styles.authors} numberOfLines={1}>
                      {b.authors.join(', ')}
                    </Text>
                  </View>
                ),
              },
              { title: 'Read', width: 220, render: (b) => `${shortDate(b.reading_starts)} to ${shortDate(b.reading_ends)}` },
              { title: 'Rating', width: 90, align: 'right', render: (b) => (b.average_rating === null ? '—' : `${b.average_rating} ★`) },
            ]}
          />
        </View>
      ) : null}
    </AdminPage>
  );
}

const styles = StyleSheet.create({
  body: { gap: 12 },
  book: { gap: 4, padding: 16 },
  label: { fontSize: 13, color: colors.muted },
  title: { fontSize: 18, fontWeight: '700', color: colors.text },
  bookTitle: { fontSize: 14, fontWeight: '600', color: colors.text },
  authors: { fontSize: 12, color: colors.muted },
});
