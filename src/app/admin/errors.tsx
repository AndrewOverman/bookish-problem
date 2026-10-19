import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { AdminPage, Badge, Chips, DataTable, SectionTitle } from '../../components/admin/AdminUI';
import { useAdminData } from '../../components/admin/useAdminData';
import { Button } from '../../components/Button';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { colors, ui } from '../../components/theme';
import {
  ERROR_PAGE,
  deleteErrors,
  getErrorGroups,
  listErrors,
  rangeStart,
  timeAgo,
  shortDate,
  type AppError,
  type ErrorKind,
  type ErrorPlatform,
  type ErrorRange,
} from '../../lib/admin';
import { errorText } from '../../lib/errorLog';
import { formatCount } from '../../lib/stats';

const RANGES: { value: ErrorRange; title: string }[] = [
  { value: '24h', title: 'Last 24 hours' },
  { value: '7d', title: '7 days' },
  { value: '30d', title: '30 days' },
  { value: 'all', title: 'All time' },
];

const KINDS: { value: ErrorKind; title: string }[] = [
  { value: 'crash', title: 'Crashes' },
  { value: 'uncaught', title: 'Uncaught' },
  { value: 'shown', title: 'Shown to people' },
];

const PLATFORMS: { value: ErrorPlatform | 'any'; title: string }[] = [
  { value: 'any', title: 'Any' },
  { value: 'ios', title: 'iOS' },
  { value: 'android', title: 'Android' },
  { value: 'web', title: 'Web' },
];

const KIND_LABEL: Record<ErrorKind, string> = { crash: 'Crash', uncaught: 'Uncaught', shown: 'Shown' };

const who = (e: AppError) =>
  e.user ? e.user.display_name?.trim() || `@${e.user.username}` : e.user_id ? 'Deleted account' : 'Signed out';

/**
 * Errors people hit in the app: crashes, errors nothing caught, and errors the app showed them.
 * Filter by words, time, kind, platform or person; the most common ones are listed first.
 */
export default function AdminErrorsScreen() {
  const params = useLocalSearchParams<{ user?: string }>();
  const userId = params.user || null;
  const [typed, setTyped] = useState('');
  const [search, setSearch] = useState('');
  const [range, setRange] = useState<ErrorRange>('7d');
  const [kinds, setKinds] = useState<ErrorKind[]>([]);
  const [platform, setPlatform] = useState<ErrorPlatform | 'any'>('any');
  const [more, setMore] = useState<AppError[]>([]);
  const [loadingMore, setLoadingMore] = useState(false);
  const [open, setOpen] = useState<string | null>(null);
  const [clearing, setClearing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  // Search as they type, once they pause.
  useEffect(() => {
    const t = setTimeout(() => setSearch(typed), 300);
    return () => clearTimeout(t);
  }, [typed]);

  const filter = { search, range, kinds, platform: platform === 'any' ? null : platform, userId };
  const filtered = Boolean(userId || search || kinds.length || platform !== 'any');
  const { data, loading, error, reload } = useAdminData(
    useCallback(async () => {
      setMore([]);
      const [errors, groups] = await Promise.all([
        listErrors({ search, range, kinds, platform: platform === 'any' ? null : platform, userId }),
        // The most common errors are for the whole app, so they're left out once anything narrows the list.
        filtered ? Promise.resolve(null) : getErrorGroups(rangeStart(range) ?? '1970-01-01T00:00:00Z'),
      ]);
      return { errors, groups };
    }, [search, range, kinds, platform, userId, filtered]),
  );

  const errors = [...(data?.errors ?? []), ...more];
  const last = more.length ? more : data?.errors ?? [];
  const canLoadMore = last.length === ERROR_PAGE;
  const filteredBy = errors.find((e) => e.user_id === userId);

  const loadMore = async () => {
    setLoadingMore(true);
    setActionError(null);
    try {
      const next = await listErrors({ ...filter, before: errors[errors.length - 1]?.created_at });
      setMore((m) => [...m, ...next]);
    } catch (e) {
      setActionError(errorText(e));
    } finally {
      setLoadingMore(false);
    }
  };

  const remove = async (ids: string[]) => {
    setBusy(true);
    setActionError(null);
    try {
      await deleteErrors(ids);
      setClearing(false);
      await reload();
    } catch (e) {
      setActionError(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  const toggleKind = (k: ErrorKind) => setKinds((ks) => (ks.includes(k) ? ks.filter((x) => x !== k) : [...ks, k]));

  return (
    <AdminPage
      title="Error log"
      subtitle={data ? `${formatCount(errors.length)}${canLoadMore ? '+' : ''} errors match` : null}
      loading={loading && !data}
      error={error}
      onRefresh={reload}
    >
      <TextInput
        value={typed}
        onChangeText={setTyped}
        placeholder="Search messages and pages"
        placeholderTextColor={colors.muted}
        autoCapitalize="none"
        autoCorrect={false}
        accessibilityLabel="Search errors"
        style={ui.input}
      />
      <Chips label="When" options={RANGES} selected={range} onSelect={setRange} />
      <Chips label="Kind" options={KINDS} selected={kinds} onSelect={toggleKind} />
      <Chips label="Platform" options={PLATFORMS} selected={platform} onSelect={setPlatform} />
      {userId ? (
        <View style={styles.userFilter}>
          <Text style={ui.body}>Only errors from {filteredBy ? who(filteredBy) : 'one person'}</Text>
          <Pressable onPress={() => router.setParams({ user: '' })} accessibilityRole="button" hitSlop={8}>
            <Text style={styles.link}>Show everyone</Text>
          </Pressable>
          <Pressable onPress={() => router.push(`/admin/users/${userId}`)} accessibilityRole="link" hitSlop={8}>
            <Text style={styles.link}>Open account</Text>
          </Pressable>
        </View>
      ) : null}
      {actionError ? <Text style={{ color: colors.danger }}>{actionError}</Text> : null}

      {data?.groups?.length ? (
        <>
          <SectionTitle>Most common</SectionTitle>
          <DataTable
            rows={data.groups}
            rowKey={(g) => `${g.kind}:${g.message}`}
            onRowPress={(g) => setTyped(g.message.slice(0, 80))}
            rowLabel={(g) => `${g.message}, ${g.occurrences} times`}
            columns={[
              { title: 'Error', render: (g) => g.message },
              { title: 'Kind', width: 100, render: (g) => <Badge text={KIND_LABEL[g.kind]} tone={g.kind === 'shown' ? 'warning' : 'danger'} /> },
              { title: 'Times', width: 80, align: 'right', render: (g) => formatCount(g.occurrences) },
              { title: 'People', width: 80, align: 'right', render: (g) => formatCount(g.people) },
              { title: 'Last seen', width: 110, render: (g) => timeAgo(g.last_seen) },
            ]}
          />
        </>
      ) : null}

      {data ? (
        <>
          <SectionTitle
            right={
              errors.length ? (
                <Pressable onPress={() => setClearing(true)} accessibilityRole="button" hitSlop={8}>
                  <Text style={[styles.link, { color: colors.danger }]}>Clear these</Text>
                </Pressable>
              ) : undefined
            }
          >
            Errors
          </SectionTitle>
          {errors.length === 0 ? <Text style={ui.subtitle}>No errors match. </Text> : null}
          {errors.map((e) => (
            <ErrorRow
              key={e.id}
              error={e}
              open={open === e.id}
              onToggle={() => setOpen(open === e.id ? null : e.id)}
              onDelete={() => remove([e.id])}
              onUser={() => e.user_id && router.setParams({ user: e.user_id })}
            />
          ))}
          {canLoadMore ? <Button title="Load more" variant="secondary" onPress={loadMore} loading={loadingMore} /> : null}
        </>
      ) : null}

      <ConfirmDialog
        visible={clearing}
        title={`Clear ${errors.length} ${errors.length === 1 ? 'error' : 'errors'}?`}
        message="The errors listed here are deleted from the log for good. Errors that don’t match the filters stay."
        confirmLabel="Clear"
        onConfirm={() => remove(errors.map((e) => e.id))}
        onCancel={() => setClearing(false)}
        busy={busy}
      />
    </AdminPage>
  );
}

function ErrorRow({ error: e, open, onToggle, onDelete, onUser }: {
  error: AppError;
  open: boolean;
  onToggle: () => void;
  onDelete: () => void;
  onUser: () => void;
}) {
  return (
    <View style={[ui.card, styles.row]}>
      <Pressable onPress={onToggle} accessibilityRole="button" accessibilityState={{ expanded: open }} style={{ gap: 6 }}>
        <View style={styles.head}>
          <Badge text={KIND_LABEL[e.kind]} tone={e.kind === 'shown' ? 'warning' : 'danger'} />
          <Text style={styles.message} numberOfLines={open ? undefined : 2}>
            {e.message}
          </Text>
        </View>
        <Text style={styles.meta}>
          {timeAgo(e.created_at)} · {e.screen ?? 'Unknown page'}
          {e.platform ? ` · ${e.platform}` : ''}
          {e.app_version ? ` · v${e.app_version}` : ''}
        </Text>
      </Pressable>
      <Text style={styles.meta}>
        {e.user_id ? (
          <Text style={styles.link} onPress={onUser} accessibilityRole="link">
            {who(e)}
          </Text>
        ) : (
          who(e)
        )}
      </Text>
      {open ? (
        <View style={{ gap: 6 }}>
          <Text style={styles.meta}>{shortDate(e.created_at)}, {new Date(e.created_at).toTimeString().slice(0, 8)}</Text>
          {e.context ? <Text style={styles.code}>{JSON.stringify(e.context, null, 2)}</Text> : null}
          {e.stack ? <Text style={styles.code}>{e.stack}</Text> : <Text style={styles.meta}>No stack trace.</Text>}
          <Pressable onPress={onDelete} accessibilityRole="button" hitSlop={8} style={{ alignSelf: 'flex-start' }}>
            <Text style={[styles.link, { color: colors.danger }]}>Delete</Text>
          </Pressable>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  userFilter: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 12 },
  link: { color: colors.primary, fontWeight: '600', fontSize: 14 },
  row: { gap: 6 },
  head: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
  message: { flex: 1, fontSize: 15, fontWeight: '600', color: colors.text },
  meta: { fontSize: 13, color: colors.muted },
  code: {
    fontFamily: 'monospace',
    fontSize: 12,
    color: colors.text,
    backgroundColor: colors.tint,
    borderRadius: 8,
    padding: 10,
  },
});
