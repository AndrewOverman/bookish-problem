import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';

import { AdminPage, Badge, DataTable, PersonCell, SectionTitle, StatTile, Tiles, UserBadges } from '../../../components/admin/AdminUI';
import { useAdminData } from '../../../components/admin/useAdminData';
import { Avatar } from '../../../components/Avatar';
import { Button } from '../../../components/Button';
import { ConfirmDialog } from '../../../components/ConfirmDialog';
import { useColumns } from '../../../components/layout';
import { PeriodChart } from '../../../components/stats/PeriodChart';
import { colors, ui } from '../../../components/theme';
import {
  adminUserName,
  describeMonth,
  getUserDetail,
  isSuspended,
  monthlyPeriods,
  runAccountAction,
  setAdmin,
  shortDate,
  timeAgo,
  updateUserProfile,
  type AccountAction,
  type UserDetail,
} from '../../../lib/admin';
import { useAuth } from '../../../lib/auth';
import { errorText } from '../../../lib/errorLog';
import { PASSWORD_MIN, usernameProblem } from '../../../lib/profile';
import { formatCount } from '../../../lib/stats';
import { READING_STATUS_LABELS } from '../../../lib/types';

type Status = { text: string; error: boolean } | null;

/** Changes that need an "are you sure?" first. */
type Pending = { title: string; message: string; confirm: string; run: () => Promise<void>; leaves?: boolean } | null;

/** One account: their reading and social numbers, and the controls to fix their profile or sign-in. */
export default function AdminUserScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { data, loading, error, reload } = useAdminData(useCallback(() => getUserDetail(id), [id]));
  const { columns, onLayout } = useColumns(360, 2);
  const user = data?.user;

  return (
    <AdminPage
      title={user ? adminUserName(user) : 'User'}
      subtitle={user?.email}
      loading={loading && !data}
      error={error}
      onRefresh={reload}
    >
      {data && user ? (
        <View style={styles.body} onLayout={onLayout}>
          <View style={[ui.card, styles.who]}>
            <Avatar url={user.avatar_url} name={adminUserName(user)} size={64} />
            <View style={{ flex: 1, gap: 4 }}>
              <Text style={styles.name}>{adminUserName(user)}</Text>
              <Text style={ui.subtitle}>
                {user.username ? `@${user.username} · ` : ''}
                {user.email ?? 'No email'}
              </Text>
              <Text style={ui.subtitle}>
                Joined {shortDate(user.created_at)} · Last signed in {timeAgo(user.last_sign_in_at)}
              </Text>
              <UserBadges user={user} />
            </View>
          </View>

          <SectionTitle>Reading</SectionTitle>
          <Tiles>
            <StatTile label="In library" value={formatCount(user.library_count)} />
            <StatTile label="Finished" value={formatCount(user.read_count)} detail={`${formatCount(data.pages_read)} pages`} />
            <StatTile label="Reading now" value={formatCount(user.reading_count)} />
            <StatTile label="Wishlist" value={formatCount(user.wishlist_count)} />
            <StatTile label="Average rating" value={data.average_rating === null ? '—' : `${data.average_rating} ★`} />
          </Tiles>
          <Tiles>
            {(['want_to_read', 'did_not_finish'] as const).map((s) => (
              <StatTile key={s} label={READING_STATUS_LABELS[s]} value={formatCount(data.status_counts?.[s] ?? 0)} />
            ))}
            <StatTile label="Lent out" value={formatCount(data.loans)} />
            <StatTile label="Own statuses" value={formatCount(data.custom_statuses)} />
          </Tiles>

          <SectionTitle>Friends and clubs</SectionTitle>
          <Tiles>
            <StatTile label="Friends" value={formatCount(user.friends_count)} detail={`${formatCount(data.pending_requests)} ${data.pending_requests === 1 ? 'request' : 'requests'} pending`} />
            <StatTile label="Clubs" value={formatCount(user.clubs_count)} />
            <StatTile label="Club posts" value={formatCount(data.posts)} />
            <StatTile
              label="Errors this week"
              value={formatCount(user.errors_7d)}
              tone={user.errors_7d ? 'danger' : undefined}
              onPress={() => router.push(`/admin/errors?user=${user.id}`)}
            />
          </Tiles>

          <View style={[styles.pair, columns > 1 && styles.pairRow]}>
            <View style={columns > 1 && styles.cell}>
              <PeriodChart
                title="Books finished per year"
                periods={data.finished_by_year.map((y) => ({ label: String(y.year), books: y.count, pages: 0 }))}
                measure="books"
              />
            </View>
            <View style={columns > 1 && styles.cell}>
              <PeriodChart
                title="Books added per month"
                periods={monthlyPeriods(data.books_added_by_month)}
                measure="books"
                describe={describeMonth(data.books_added_by_month)}
              />
            </View>
          </View>

          <SectionTitle>Recently added</SectionTitle>
          <DataTable
            rows={data.recent_books}
            rowKey={(b) => `${b.title}-${b.added_at}`}
            empty="No books yet."
            columns={[
              { title: 'Book', render: (b) => <BookCell title={b.title} authors={b.authors} /> },
              { title: 'Shelf', width: 100, render: (b) => (b.shelf === 'library' ? 'Library' : 'Wishlist') },
              { title: 'Status', width: 130, render: (b) => READING_STATUS_LABELS[b.reading_status] },
              { title: 'Added', width: 110, render: (b) => shortDate(b.added_at) },
            ]}
          />

          <View style={[styles.pair, columns > 1 && styles.pairRow]}>
            <View style={[{ gap: 8 }, columns > 1 && styles.cell]}>
              <SectionTitle>Clubs</SectionTitle>
              <DataTable
                rows={data.clubs}
                rowKey={(c) => c.id}
                empty="Not in any clubs."
                onRowPress={(c) => router.push(`/admin/clubs/${c.id}`)}
                rowLabel={(c) => c.name}
                columns={[
                  { title: 'Club', render: (c) => c.name },
                  { title: 'Role', width: 100, render: (c) => (c.owner ? 'Owner' : c.status === 'joined' ? 'Member' : 'Invited') },
                ]}
              />
            </View>
            <View style={[{ gap: 8 }, columns > 1 && styles.cell]}>
              <SectionTitle>Friends</SectionTitle>
              <DataTable
                rows={data.friends}
                rowKey={(f) => f.id}
                empty="No friends yet."
                onRowPress={(f) => router.push(`/admin/users/${f.id}`)}
                rowLabel={(f) => f.display_name || `@${f.username}`}
                columns={[
                  {
                    title: 'Friend',
                    render: (f) => <PersonCell name={f.display_name || `@${f.username}`} detail={`@${f.username}`} avatarUrl={f.avatar_url} />,
                  },
                ]}
              />
            </View>
          </View>

          <SectionTitle
            right={
              <Text style={styles.link} onPress={() => router.push(`/admin/errors?user=${user.id}`)} accessibilityRole="link">
                See all
              </Text>
            }
          >
            Recent errors
          </SectionTitle>
          <DataTable
            rows={data.recent_errors}
            rowKey={(e) => e.id}
            empty="No errors. Nice."
            onRowPress={() => router.push(`/admin/errors?user=${user.id}`)}
            columns={[
              { title: 'Error', render: (e) => e.message },
              { title: 'Kind', width: 100, render: (e) => <Badge text={e.kind.charAt(0).toUpperCase() + e.kind.slice(1)} tone={e.kind === 'shown' ? 'warning' : 'danger'} /> },
              { title: 'Where', width: 160, render: (e) => `${e.screen ?? '—'}${e.platform ? ` · ${e.platform}` : ''}` },
              { title: 'When', width: 110, render: (e) => timeAgo(e.created_at) },
            ]}
          />

          {/* Keyed on the saved values, so the fields show what a reload brought back after a change. */}
          <Manage key={`${user.username}|${user.display_name}|${user.email}`} detail={data} onChanged={reload} />
        </View>
      ) : null}
    </AdminPage>
  );
}

function BookCell({ title, authors }: { title: string; authors: string[] }) {
  return (
    <View>
      <Text style={styles.bookTitle} numberOfLines={1}>
        {title}
      </Text>
      <Text style={styles.bookAuthors} numberOfLines={1}>
        {authors.join(', ')}
      </Text>
    </View>
  );
}

/** Fixing the profile, and the sign-in controls that go through the admin-users function. */
function Manage({ detail, onChanged }: { detail: UserDetail; onChanged: () => void }) {
  const user = detail.user;
  const me = useAuth().session?.user.id;
  const self = me === user.id;
  const [username, setUsername] = useState(user.username ?? '');
  const [displayName, setDisplayName] = useState(user.display_name ?? '');
  const [email, setEmail] = useState(user.email ?? '');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [status, setStatus] = useState<Status>(null);
  const [pending, setPending] = useState<Pending>(null);
  const [confirmError, setConfirmError] = useState<string | null>(null);

  const run = async (key: string, work: () => Promise<void>, done: string) => {
    setBusy(key);
    setStatus(null);
    try {
      await work();
      setStatus({ text: done, error: false });
      onChanged();
    } catch (e) {
      setStatus({ text: errorText(e), error: true });
    } finally {
      setBusy(null);
    }
  };
  const account = (key: string, input: AccountAction, done: string) => run(key, () => runAccountAction(user.id, input), done);

  const confirm = async () => {
    if (!pending) return;
    setBusy('confirm');
    setConfirmError(null);
    try {
      await pending.run();
      setPending(null);
      if (!pending.leaves) onChanged();
    } catch (e) {
      setConfirmError(errorText(e));
    } finally {
      setBusy(null);
    }
  };

  const name = adminUserName(user);
  const suspended = isSuspended(user);
  const usernameIssue = username.trim() ? usernameProblem(username.trim().toLowerCase()) : 'A username is needed.';

  return (
    <View style={{ gap: 12 }}>
      <SectionTitle>Manage</SectionTitle>
      {status ? (
        <Text style={{ color: status.error ? colors.danger : colors.text }} accessibilityLiveRegion="polite">
          {status.text}
        </Text>
      ) : null}

      <View style={[ui.card, styles.form]}>
        <Text style={styles.formTitle}>Profile</Text>
        <Text style={styles.label}>Username</Text>
        <TextInput value={username} onChangeText={setUsername} autoCapitalize="none" autoCorrect={false} style={ui.input} accessibilityLabel="Username" />
        <Text style={styles.label}>Display name</Text>
        <TextInput value={displayName} onChangeText={setDisplayName} maxLength={50} style={ui.input} accessibilityLabel="Display name" />
        {username.trim() !== (user.username ?? '') && usernameIssue ? <Text style={styles.hint}>{usernameIssue}</Text> : null}
        <View style={styles.actions}>
          <Button
            title="Save profile"
            onPress={() => run('profile', () => updateUserProfile(user.id, username, displayName), 'Profile saved.')}
            loading={busy === 'profile'}
            disabled={Boolean(usernameIssue)}
          />
          {user.avatar_url ? (
            <Button
              title="Remove picture"
              variant="secondary"
              onPress={() => account('avatar', { action: 'remove_avatar' }, 'Picture removed.')}
              loading={busy === 'avatar'}
            />
          ) : null}
        </View>
      </View>

      <View style={[ui.card, styles.form]}>
        <Text style={styles.formTitle}>Sign-in</Text>
        <Text style={styles.label}>Email</Text>
        <TextInput
          value={email}
          onChangeText={setEmail}
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType="email-address"
          style={ui.input}
          accessibilityLabel="Email"
        />
        <Text style={styles.hint}>Changed straight away and marked confirmed. No email is sent.</Text>
        <View style={styles.actions}>
          <Button
            title="Change email"
            variant="secondary"
            onPress={() => account('email', { action: 'set_email', email }, `Email changed to ${email.trim()}.`)}
            loading={busy === 'email'}
            disabled={!email.trim() || email.trim() === user.email}
          />
          {!user.email_confirmed_at ? (
            <Button
              title="Mark email confirmed"
              variant="secondary"
              onPress={() => account('confirm-email', { action: 'confirm_email' }, 'Email marked as confirmed.')}
              loading={busy === 'confirm-email'}
            />
          ) : null}
        </View>

        <Text style={styles.label}>New password</Text>
        <TextInput
          value={password}
          onChangeText={setPassword}
          secureTextEntry
          autoCapitalize="none"
          style={ui.input}
          accessibilityLabel="New password"
          placeholder={`At least ${PASSWORD_MIN} characters`}
          placeholderTextColor={colors.muted}
        />
        <View style={styles.actions}>
          <Button
            title="Set password"
            variant="secondary"
            onPress={() =>
              run(
                'password',
                async () => {
                  await runAccountAction(user.id, { action: 'set_password', password });
                  setPassword('');
                },
                'Password changed. Tell them the new one somewhere safe.',
              )
            }
            loading={busy === 'password'}
            disabled={password.length < PASSWORD_MIN}
          />
          <Button
            title="Email a reset link"
            variant="secondary"
            onPress={() => account('reset', { action: 'send_password_reset' }, `Reset link sent to ${user.email}.`)}
            loading={busy === 'reset'}
            disabled={!user.email}
          />
        </View>
      </View>

      <View style={[ui.card, styles.form]}>
        <Text style={styles.formTitle}>Access</Text>
        {self ? <Text style={styles.hint}>This is your own account, so it can’t be suspended or deleted here.</Text> : null}
        <View style={styles.actions}>
          {suspended ? (
            <Button title="Lift suspension" variant="secondary" onPress={() => account('unsuspend', { action: 'unsuspend' }, `${name} can sign in again.`)} loading={busy === 'unsuspend'} />
          ) : (
            <Button
              title="Suspend"
              variant="danger"
              disabled={self}
              onPress={() =>
                setPending({
                  title: `Suspend ${name}?`,
                  message: 'They’re signed out and can’t sign in until you lift the suspension. Their library and clubs stay as they are.',
                  confirm: 'Suspend',
                  run: () => runAccountAction(user.id, { action: 'suspend' }),
                })
              }
            />
          )}
          <Button
            title={user.is_admin ? 'Remove admin' : 'Make admin'}
            variant="secondary"
            onPress={() =>
              setPending({
                title: user.is_admin ? `Remove ${name} as an admin?` : `Make ${name} an admin?`,
                message: user.is_admin
                  ? 'They lose access to this dashboard.'
                  : 'They’ll see every account, club and error here, and can change anyone’s profile and sign-in.',
                confirm: user.is_admin ? 'Remove admin' : 'Make admin',
                run: () => setAdmin(user.id, !user.is_admin),
              })
            }
          />
          <Button
            title="Delete account"
            variant="danger"
            disabled={self}
            onPress={() =>
              setPending({
                title: `Delete ${name}’s account?`,
                message: 'Their library, wishlist, friends, clubs they own and profile picture are deleted for good. This can’t be undone.',
                confirm: 'Delete for good',
                leaves: true,
                run: async () => {
                  await runAccountAction(user.id, { action: 'delete_user' });
                  router.replace('/admin/users');
                },
              })
            }
          />
        </View>
      </View>

      <ConfirmDialog
        visible={pending !== null}
        title={pending?.title ?? ''}
        message={pending?.message ?? ''}
        confirmLabel={pending?.confirm ?? ''}
        onConfirm={confirm}
        onCancel={() => {
          setPending(null);
          setConfirmError(null);
        }}
        busy={busy === 'confirm'}
        error={confirmError}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  body: { gap: 12 },
  who: { flexDirection: 'row', alignItems: 'center', gap: 16, padding: 16 },
  name: { fontSize: 20, fontWeight: '700', color: colors.text },
  pair: { gap: 16 },
  pairRow: { flexDirection: 'row' },
  cell: { flex: 1, minWidth: 0 },
  link: { color: colors.primary, fontWeight: '600', fontSize: 14 },
  bookTitle: { fontSize: 14, fontWeight: '600', color: colors.text },
  bookAuthors: { fontSize: 12, color: colors.muted },
  form: { gap: 8, padding: 16 },
  formTitle: { fontSize: 17, fontWeight: '700', color: colors.text },
  label: { fontSize: 13, color: colors.muted, marginTop: 4 },
  hint: { fontSize: 13, color: colors.muted },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 4 },
});
