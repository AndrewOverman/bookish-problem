import { router } from 'expo-router';
import { useMemo } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { AdminPage, BarList, DataTable, SectionTitle, StatTile, Tiles } from '../../components/admin/AdminUI';
import { useAdminData } from '../../components/admin/useAdminData';
import { useColumns } from '../../components/layout';
import { PeriodChart } from '../../components/stats/PeriodChart';
import { colors } from '../../components/theme';
import { describeMonth, getAppStats, monthlyPeriods, type BookCount } from '../../lib/admin';
import { formatCount } from '../../lib/stats';
import { READING_STATUS_LABELS, type ReadingStatus } from '../../lib/types';

const STATUSES: ReadingStatus[] = ['want_to_read', 'reading', 'read', 'did_not_finish'];

/** The dashboard's front page: how big the app is, how it's growing, and what people collect. */
export default function AdminOverviewScreen() {
  const { data: stats, loading, error, reload } = useAdminData(getAppStats);
  const { columns, onLayout } = useColumns(360, 3);

  const charts = useMemo(
    () =>
      stats
        ? [
            { title: 'Sign-ups per month', months: stats.signups_by_month, noun: ['sign-up', 'sign-ups'] as [string, string] },
            { title: 'Books added per month', months: stats.books_added_by_month, noun: ['book', 'books'] as [string, string] },
            { title: 'Books finished per month', months: stats.books_finished_by_month, noun: ['book', 'books'] as [string, string] },
          ]
        : [],
    [stats],
  );

  const n = formatCount;
  return (
    <AdminPage title="Admin" subtitle="Everything happening across Bookish Problem" loading={loading && !stats} error={error} onRefresh={reload}>
      {stats ? (
        <View style={styles.body} onLayout={onLayout}>
          <SectionTitle>People</SectionTitle>
          <Tiles>
            <StatTile label="Users" value={n(stats.users)} detail={`${n(stats.new_users_7d)} new this week`} onPress={() => router.push('/admin/users')} />
            <StatTile label="Active this week" value={n(stats.active_users_7d)} detail={`${n(stats.active_users_30d)} this month`} />
            <StatTile label="New this month" value={n(stats.new_users_30d)} />
            <StatTile label="Unconfirmed email" value={n(stats.unconfirmed_users)} />
            <StatTile label="Suspended" value={n(stats.suspended_users)} />
            <StatTile
              label="Plus members"
              value={n(stats.plus_members)}
              detail={`${n(stats.paying_subscribers)} paying, ${n(stats.trials_running)} on a trial`}
            />
          </Tiles>

          <SectionTitle>Collections</SectionTitle>
          <Tiles>
            <StatTile label="Books in libraries" value={n(stats.library_copies)} detail={`${n(stats.editions)} editions in the catalogue`} />
            <StatTile label="On wishlists" value={n(stats.wishlist_items)} />
            <StatTile label="Books finished" value={n(stats.books_read)} />
            <StatTile label="Lent out" value={n(stats.loans)} />
          </Tiles>

          <SectionTitle>Friends and clubs</SectionTitle>
          <Tiles>
            <StatTile label="Friendships" value={n(stats.friendships)} detail={`${n(stats.friend_requests)} requests waiting`} />
            <StatTile label="Book clubs" value={n(stats.clubs)} detail={`${n(stats.club_members)} members, ${n(stats.club_invites)} invited`} onPress={() => router.push('/admin/clubs')} />
            <StatTile label="Club polls" value={n(stats.polls)} detail={`${n(stats.votes)} votes`} />
            <StatTile label="Discussion posts" value={n(stats.posts)} />
            <StatTile
              label="Errors today"
              value={n(stats.errors_24h)}
              detail={`${n(stats.errors_7d)} this week`}
              tone={stats.errors_24h > 0 ? 'danger' : undefined}
              onPress={() => router.push('/admin/errors')}
            />
          </Tiles>

          <SectionTitle>Over the last 12 months</SectionTitle>
          <View style={[styles.charts, columns > 1 && styles.chartsRow]}>
            {charts.map((c) => (
              <View key={c.title} style={columns > 1 && styles.chartCell}>
                <PeriodChart title={c.title} periods={monthlyPeriods(c.months)} measure="books" describe={describeMonth(c.months)} noun={c.noun} />
              </View>
            ))}
          </View>

          <SectionTitle>Library books by reading status</SectionTitle>
          <BarList items={STATUSES.map((s) => ({ label: READING_STATUS_LABELS[s], value: stats.status_counts?.[s] ?? 0 }))} />

          <View style={[styles.charts, columns > 1 && styles.chartsRow]}>
            <View style={[{ gap: 8 }, columns > 1 && styles.chartCell]}>
              <SectionTitle>Most collected</SectionTitle>
              <BookTable rows={stats.top_books} count={(b) => b.owners ?? 0} countTitle="Libraries" />
            </View>
            <View style={[{ gap: 8 }, columns > 1 && styles.chartCell]}>
              <SectionTitle>Most wished for</SectionTitle>
              <BookTable rows={stats.top_wished} count={(b) => b.wanted ?? 0} countTitle="Wishlists" />
            </View>
          </View>
        </View>
      ) : null}
    </AdminPage>
  );
}

function BookTable({ rows, count, countTitle }: { rows: BookCount[]; count: (b: BookCount) => number; countTitle: string }) {
  return (
    <DataTable
      rows={rows}
      rowKey={(b) => b.id}
      empty="No books yet."
      onRowPress={(b) => b.isbn13 && router.push(`/book/${b.isbn13}`)}
      rowLabel={(b) => `${b.title}, ${count(b)} ${countTitle.toLowerCase()}`}
      columns={[
        {
          title: 'Book',
          render: (b) => (
            <View>
              <Text style={styles.title} numberOfLines={1}>
                {b.title}
              </Text>
              <Text style={styles.authors} numberOfLines={1}>
                {b.authors.join(', ')}
              </Text>
            </View>
          ),
        },
        { title: countTitle, width: 100, align: 'right', render: (b) => formatCount(count(b)) },
      ]}
    />
  );
}

const styles = StyleSheet.create({
  body: { gap: 12 },
  charts: { gap: 16 },
  chartsRow: { flexDirection: 'row' },
  chartCell: { flex: 1, minWidth: 0 },
  title: { fontSize: 14, fontWeight: '600', color: colors.text },
  authors: { fontSize: 12, color: colors.muted },
});
