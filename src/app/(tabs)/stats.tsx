import { useFocusEffect } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';

import { EmptyState } from '../../components/EmptyState';
import { Page, PageHeader, useColumns } from '../../components/layout';
import { SignInPrompt } from '../../components/SignInPrompt';
import { PlusUpsell } from '../../components/PlusUpsell';
import { PeriodChart } from '../../components/stats/PeriodChart';
import { colors, ui } from '../../components/theme';
import { useAuth } from '../../lib/auth';
import { getReadBooks } from '../../lib/collection';
import { usePlan } from '../../lib/plus';
import { byMonth, byYear, formatCount, summarize, yearsRead, type StatsScope } from '../../lib/stats';
import type { UserBook } from '../../lib/types';
import { shownError } from '../../lib/errorLog';

const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

function useReadBooks(userId: string | undefined) {
  const [items, setItems] = useState<UserBook[]>([]);
  // Starts as loading, so "No finished books yet" doesn't flash before the first load.
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!userId) return;
    setLoading(true);
    try {
      setItems(await getReadBooks(userId));
      setError(null);
    } catch (e) {
      setError(shownError(e));
    } finally {
      setLoading(false);
    }
  }, [userId]);

  // Refresh on every visit, so a book just marked finished shows up.
  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  return { items, loading, error, reload: load };
}

export default function StatsScreen() {
  const { session } = useAuth();
  const { items, loading, error, reload } = useReadBooks(session?.user.id);
  const { unlocked } = usePlan(session?.user.id);
  const [scope, setScope] = useState<StatsScope>('all');
  const { columns, onLayout } = useColumns(400, 2);

  const years = useMemo(() => yearsRead(items), [items]);
  const summary = useMemo(() => summarize(items, scope), [items, scope]);
  const periods = useMemo(() => (scope === 'all' ? byYear(items) : byMonth(items, scope)), [items, scope]);

  if (!session) return <SignInPrompt what="your reading statistics" title="Statistics" />;
  if (error) return <Text style={ui.empty}>{error}</Text>;

  const describe = scope === 'all' ? (l: string) => l : (l: string) => `${MONTH_NAMES[monthIndex(l)]} ${scope}`;
  const per = scope === 'all' ? 'year' : 'month';
  const notes = [
    summary.missingPages > 0 &&
      `${summary.missingPages} ${summary.missingPages === 1 ? 'book has' : 'books have'} no page count, so pages read is a little low.`,
    summary.undated > 0 &&
      `${summary.undated} ${summary.undated === 1 ? 'book has' : 'books have'} no finish date. ${summary.undated === 1 ? 'It counts' : 'They count'} toward all-time totals but not any year. Add a date on the book’s details.`,
  ].filter(Boolean) as string[];

  return (
    <ScrollView
      style={ui.screen}
      contentContainerStyle={styles.scroll}
      refreshControl={<RefreshControl refreshing={loading && items.length > 0} onRefresh={reload} />}
      onLayout={onLayout}
    >
      <Page>
        <PageHeader title="Statistics" subtitle="How much you’ve read, by year and all time" />

        {loading && !items.length ? (
          <ActivityIndicator style={{ marginTop: 48 }} color={colors.primary} />
        ) : !items.length ? (
          <EmptyState
            icon="stats-chart-outline"
            title="No finished books yet"
            text="Mark a book as finished and your totals and charts will appear here."
          />
        ) : (
          <View style={styles.body}>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.scopes}>
              {(['all', ...years] as StatsScope[]).map((s) => (
                <Pressable
                  key={s}
                  onPress={() => setScope(s)}
                  accessibilityRole="button"
                  accessibilityState={{ selected: scope === s }}
                  style={[styles.chip, scope === s && styles.chipActive]}
                >
                  <Text style={[styles.chipText, scope === s && styles.chipTextActive]}>
                    {s === 'all' ? 'All time' : s}
                  </Text>
                </Pressable>
              ))}
            </ScrollView>

            <View style={styles.tiles}>
              <Tile label="Books read" value={formatCount(summary.books)} />
              <Tile label="Pages read" value={formatCount(summary.pages)} />
              <Tile
                label="Average length"
                value={summary.averagePages === null ? '—' : `${formatCount(summary.averagePages)}`}
                unit={summary.averagePages === null ? undefined : 'pages'}
              />
              <Tile
                label="Longest book"
                value={summary.longest ? formatCount(summary.longest.books.page_count ?? 0) : '—'}
                unit={summary.longest ? 'pages' : undefined}
                detail={summary.longest?.books.title}
              />
            </View>

            {notes.map((n) => (
              <Text key={n} style={styles.note}>
                {n}
              </Text>
            ))}

            {summary.books === 0 && scope !== 'all' ? (
              <Text style={ui.empty}>Nothing finished in {scope}.</Text>
            ) : periods.length && !unlocked ? (
              <PlusUpsell
                title="See your reading charts with Plus"
                text={`Books and pages per ${per}, with your totals above. Your summary stays free.`}
              />
            ) : periods.length ? (
              <View style={[styles.charts, columns > 1 && styles.chartsRow]}>
                <View style={columns > 1 && styles.chartCell}>
                  <PeriodChart key={`books-${scope}`} title={`Books per ${per}`} periods={periods} measure="books" describe={describe} />
                </View>
                <View style={columns > 1 && styles.chartCell}>
                  <PeriodChart key={`pages-${scope}`} title={`Pages per ${per}`} periods={periods} measure="pages" describe={describe} />
                </View>
              </View>
            ) : null}
          </View>
        )}
      </Page>
    </ScrollView>
  );
}

function monthIndex(label: string) {
  return MONTH_NAMES.findIndex((m) => m.startsWith(label));
}

function Tile({ label, value, unit, detail }: { label: string; value: string; unit?: string; detail?: string }) {
  return (
    <View style={[ui.card, styles.tile]} accessible accessibilityLabel={`${label}: ${value}${unit ? ` ${unit}` : ''}${detail ? `, ${detail}` : ''}`}>
      <Text style={styles.tileLabel}>{label}</Text>
      <Text style={styles.tileValue}>
        {value}
        {unit ? <Text style={styles.tileUnit}> {unit}</Text> : null}
      </Text>
      {detail ? (
        <Text style={styles.tileDetail} numberOfLines={1}>
          {detail}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  scroll: { paddingBottom: 32 },
  body: { gap: 16, padding: 16, paddingTop: 12 },
  scopes: { gap: 8, paddingVertical: 2 },
  chip: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 16,
    paddingHorizontal: 14,
    paddingVertical: 7,
    backgroundColor: colors.surface,
  },
  chipActive: { backgroundColor: colors.primary, borderColor: colors.primary },
  chipText: { fontSize: 15, color: colors.text },
  chipTextActive: { color: colors.primaryText, fontWeight: '600' },
  tiles: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  tile: { flexGrow: 1, flexBasis: 150, gap: 2, padding: 14 },
  tileLabel: { fontSize: 13, color: colors.muted },
  tileValue: { fontSize: 28, fontWeight: '700', color: colors.text, fontVariant: ['tabular-nums'] },
  tileUnit: { fontSize: 15, fontWeight: '400', color: colors.muted },
  tileDetail: { fontSize: 13, color: colors.muted },
  note: { fontSize: 14, lineHeight: 20, color: colors.muted },
  charts: { gap: 16 },
  chartsRow: { flexDirection: 'row' },
  chartCell: { flex: 1 },
});
