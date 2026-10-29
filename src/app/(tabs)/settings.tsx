import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { useEffect, useState, type ComponentProps, type ReactNode } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';

import { SPINE_THEMES, type SpineTheme } from '../../components/bookshelf/bookLook';
import { ShelfPreview } from '../../components/bookshelf/ShelfPreview';
import { Button } from '../../components/Button';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { PageHeader, useIsWide, usePageStyle } from '../../components/layout';
import { PlusMark } from '../../components/PlusUpsell';
import { ProfileLink } from '../../components/ProfileLink';
import { SignInPrompt } from '../../components/SignInPrompt';
import { colors, radius, typeScale, ui } from '../../components/theme';
import { deleteMyAccount } from '../../lib/account';
import { useIsAdmin } from '../../lib/admin';
import { useAuth } from '../../lib/auth';
import { friendlyError } from '../../lib/errors';
import { STORE_NAMES, useBuyStore, type BuyChoice } from '../../lib/buyLinks';
import { getActivitySharing, setActivitySharing } from '../../lib/friendActivity';
import { exportFileName, exportLibrary, saveTextFile } from '../../lib/libraryExport';
import { formatPlanDate, usePlan } from '../../lib/plus';
import { useShelfDisplay } from '../../lib/preferences';
import { useSpineTheme } from '../../lib/spineTheme';
import { supabase } from '../../lib/supabase';
import type { ShelfDisplay } from '../../lib/types';

const OPTIONS: { value: ShelfDisplay; title: string; detail: string }[] = [
  { value: 'spines', title: 'Spines', detail: 'Books stand side by side, showing their spines.' },
  { value: 'covers', title: 'Covers', detail: 'Books face out, showing their front covers.' },
  { value: 'list', title: 'List', detail: 'One book per row, with its rating and tags.' },
];

export default function SettingsScreen() {
  const { session } = useAuth();
  const { display, setDisplay } = useShelfDisplay(session?.user.id);
  const [error, setError] = useState<string | null>(null);
  const wide = useIsWide();
  const page = usePageStyle('narrow');
  const userId = session?.user.id;
  // Undefined while loading; null when the setting couldn't be read.
  const [sharing, setSharing] = useState<boolean | null | undefined>(undefined);
  const { plan, unlocked } = usePlan(userId);
  const spine = useSpineTheme();
  const buy = useBuyStore();
  const [exporting, setExporting] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const admin = useIsAdmin(userId);

  useEffect(() => {
    if (!userId) return;
    let cancelled = false;
    getActivitySharing(userId).then((share) => {
      if (!cancelled) setSharing(share);
    });
    return () => {
      cancelled = true;
    };
  }, [userId]);

  if (!session) return <SignInPrompt what="your settings" title="Settings" />;

  const choose = (value: ShelfDisplay) => {
    setError(null);
    setDisplay(value).catch((e) => setError(friendlyError(e)));
  };

  const toggleSharing = (share: boolean) => {
    const previous = sharing;
    setError(null);
    setSharing(share);
    setActivitySharing(session.user.id, share).catch((e) => {
      setSharing(previous);
      setError(friendlyError(e));
    });
  };

  const chooseTheme = (theme: SpineTheme) => {
    if (!unlocked && theme !== 'classic') {
      router.push('/plus');
      return;
    }
    setError(null);
    spine.setTheme(theme).catch((e) => setError(friendlyError(e)));
  };

  const exportCsv = async () => {
    setExporting(true);
    setError(null);
    try {
      await saveTextFile(exportFileName(), await exportLibrary(session.user.id));
    } catch (e) {
      setError(friendlyError(e));
    } finally {
      setExporting(false);
    }
  };

  const deleteAccount = async () => {
    setDeleting(true);
    setDeleteError(null);
    try {
      await deleteMyAccount(session.user.id);
      setConfirmDelete(false);
      router.navigate('/');
    } catch (e) {
      setDeleteError(e instanceof Error ? e.message : String(e));
    } finally {
      setDeleting(false);
    }
  };

  const plusLine =
    plan.source === 'trial' && plan.trialEndsAt
      ? `Free trial until ${formatPlanDate(plan.trialEndsAt)}`
      : plan.subscription?.status === 'cancelled' && plan.subscription.ends_at
        ? `Cancelled. On until ${formatPlanDate(plan.subscription.ends_at)}`
        : plan.plus && plan.subscription?.renews_at
          ? `Renews ${formatPlanDate(plan.subscription.renews_at)}`
          : plan.plus
            ? 'Thank you for supporting Bookish Problem'
            : 'Charts, more tags and clubs, import and spine colors';

  return (
    <ScrollView
      style={ui.screen}
      contentContainerStyle={wide ? [ui.content, page, styles.wideContent] : ui.content}
    >
      <PageHeader title="Settings" />
      {/* Wide screens open Profile from the sidebar instead. */}
      {!wide && <ProfileLink onPress={() => router.push('/profile')} />}
      {plan.available ? (
        <Pressable
          onPress={() => router.push('/plus')}
          accessibilityRole="link"
          style={({ pressed }) => [ui.card, styles.linkRow, !wide && styles.section, pressed && { opacity: 0.7 }]}
        >
          <PlusMark />
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={[ui.body, { fontWeight: '700' }]}>{plan.plus ? 'Bookish Problem Plus' : 'Get Bookish Problem Plus'}</Text>
            <Text style={ui.subtitle}>{plusLine}</Text>
          </View>
          <Ionicons name="chevron-forward" size={18} color={colors.muted} />
        </Pressable>
      ) : null}
      <Text style={[styles.heading, !wide && styles.section]}>Bookshelf</Text>
      <Text style={ui.subtitle}>How books look in your library and your friends’ libraries.</Text>
      {OPTIONS.map((o) => {
        const selected = display === o.value;
        return (
          <Pressable
            key={o.value}
            onPress={() => choose(o.value)}
            accessibilityRole="radio"
            accessibilityState={{ checked: selected }}
            style={[ui.card, styles.option, selected && styles.selected]}
          >
            <ShelfPreview display={o.value} />
            <View style={{ gap: 2 }}>
              <Text style={[ui.body, { fontWeight: '700' }]}>{o.title}</Text>
              <Text style={ui.subtitle}>{o.detail}</Text>
            </View>
          </Pressable>
        );
      })}
      {plan.available ? (
        <>
          <View style={[styles.headingRow, styles.section]}>
            <Text style={styles.heading}>Spine colors</Text>
            {!unlocked ? <PlusMark /> : null}
          </View>
          <View style={styles.themes}>
            {(Object.keys(SPINE_THEMES) as SpineTheme[]).map((t) => {
              const selected = (unlocked ? spine.saved : 'classic') === t;
              return (
                <Pressable
                  key={t}
                  onPress={() => chooseTheme(t)}
                  accessibilityRole="radio"
                  accessibilityState={{ checked: selected }}
                  accessibilityLabel={`${SPINE_THEMES[t].name} spine colors`}
                  style={[ui.card, styles.theme, selected && styles.selected]}
                >
                  <ShelfPreview display="spines" theme={t} />
                  <Text style={[ui.body, { fontWeight: '600' }]}>{SPINE_THEMES[t].name}</Text>
                </Pressable>
              );
            })}
          </View>
        </>
      ) : null}
      <Text style={[styles.heading, styles.section]}>Friends</Text>
      <View style={[ui.card, styles.switchRow]}>
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={[ui.body, { fontWeight: '700' }]}>Share my reading activity</Text>
          <Text style={ui.subtitle}>Friends see a short note when you start or finish a book.</Text>
        </View>
        {/* Hidden until the real value loads, so it never shows on before it's known. */}
        {typeof sharing === 'boolean' ? (
          <Switch
            value={sharing}
            onValueChange={toggleSharing}
            accessibilityLabel="Share my reading activity"
            trackColor={{ true: colors.primary, false: colors.border }}
            thumbColor={colors.surface}
          />
        ) : sharing === undefined ? (
          <ActivityIndicator color={colors.primary} />
        ) : null}
      </View>
      {sharing === null ? <Text style={ui.subtitle}>This setting isn’t available right now. Please try again later.</Text> : null}
      {error ? <Text style={{ color: colors.danger }}>Couldn’t save. {error}</Text> : null}
      {buy.stores.length ? (
        <>
          <Text style={[styles.heading, styles.section]}>Buy links</Text>
          <Text style={ui.subtitle}>Wishlist books show a button to buy them. We may earn a commission at no cost to you.</Text>
          <View style={styles.choices}>
            {([...buy.stores, 'off'] as BuyChoice[]).map((c) => (
              <Pressable
                key={c}
                onPress={() => buy.setChoice(c)}
                accessibilityRole="radio"
                accessibilityState={{ checked: buy.choice === c }}
                style={[styles.choice, buy.choice === c && styles.choiceOn]}
              >
                <Text style={[styles.choiceText, buy.choice === c && styles.choiceTextOn]}>
                  {c === 'off' ? 'Don’t show' : STORE_NAMES[c]}
                </Text>
              </Pressable>
            ))}
          </View>
        </>
      ) : null}

      <Text style={[styles.heading, styles.section]}>Your books</Text>
      <SettingsRow
        icon="download-outline"
        title="Export my library"
        detail="Every book on your shelves as a CSV file, for spreadsheets or other apps."
        onPress={exportCsv}
        busy={exporting}
      />
      <SettingsRow
        icon="cloud-upload-outline"
        title="Import from Goodreads or StoryGraph"
        detail="Bring your library across from a CSV export."
        onPress={() => router.push('/import')}
        right={!unlocked ? <PlusMark /> : undefined}
      />


      {/* Wide screens open the dashboard from the sidebar. */}
      {admin && !wide ? (
        <>
          <Text style={[styles.heading, styles.section]}>Admin</Text>
          <SettingsRow
            icon="shield-checkmark-outline"
            title="Admin dashboard"
            detail="Users, book clubs, app statistics and the error log."
            onPress={() => router.push('/admin')}
          />
        </>
      ) : null}

      <Text style={[styles.heading, styles.section]}>About</Text>
      <View style={styles.legal}>
        <Text style={styles.legalLink} accessibilityRole="link" onPress={() => router.push('/legal/terms')}>
          Terms of Service
        </Text>
        <Text style={styles.legalLink} accessibilityRole="link" onPress={() => router.push('/legal/privacy')}>
          Privacy Policy
        </Text>
        <Text style={styles.legalLink} accessibilityRole="link" onPress={() => router.push('/legal/refunds')}>
          Refund Policy
        </Text>
      </View>
      {/* Wide screens sign out from the sidebar. */}
      {!wide && (
        <View style={styles.signOut}>
          <Button title="Sign out" variant="secondary" onPress={() => void supabase.auth.signOut().then(() => router.navigate('/'))} />
        </View>
      )}
      <View style={styles.deleteAccount}>
        <Button title="Delete my account" variant="danger" onPress={() => setConfirmDelete(true)} />
      </View>
      <ConfirmDialog
        visible={confirmDelete}
        title="Delete your account?"
        message="Your library, wishlist, ratings, notes, friends, clubs you run and everything else on your account will be deleted for good. Export your library first if you want a copy."
        confirmLabel="Delete account"
        busy={deleting}
        error={deleteError}
        onCancel={() => {
          setConfirmDelete(false);
          setDeleteError(null);
        }}
        onConfirm={deleteAccount}
      />
    </ScrollView>
  );
}

function SettingsRow({
  icon,
  title,
  detail,
  onPress,
  busy,
  right,
}: {
  icon: ComponentProps<typeof Ionicons>['name'];
  title: string;
  detail: string;
  onPress: () => void;
  busy?: boolean;
  right?: ReactNode;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={busy}
      accessibilityRole="button"
      accessibilityState={{ busy }}
      style={({ pressed }) => [ui.card, styles.linkRow, (pressed || busy) && { opacity: 0.6 }]}
    >
      <Ionicons name={icon} size={22} color={colors.primary} />
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={[ui.body, { fontWeight: '700' }]}>{title}</Text>
        <Text style={ui.subtitle}>{detail}</Text>
      </View>
      {right ?? <Ionicons name="chevron-forward" size={18} color={colors.muted} />}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  wideContent: { paddingTop: 0, paddingBottom: 48 },
  signOut: { marginTop: 24 },
  deleteAccount: { marginTop: 12 },
  linkRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  headingRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  themes: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  theme: { flexGrow: 1, flexBasis: 200, gap: 8 },
  choices: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  choice: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.card,
    paddingHorizontal: 12,
    paddingVertical: 8,
    backgroundColor: colors.surface,
  },
  choiceOn: { backgroundColor: colors.primary, borderColor: colors.primary },
  choiceText: { fontSize: typeScale.body, color: colors.text },
  choiceTextOn: { color: colors.primaryText, fontWeight: '600' },
  legal: { gap: 10 },
  legalLink: { fontSize: typeScale.body, color: colors.primary, fontWeight: '600' },
  heading: { fontSize: typeScale.body, fontWeight: '600', color: colors.text },
  section: { marginTop: 12 },
  option: { gap: 12 },
  switchRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  selected: { borderColor: colors.primary, borderWidth: 2 },
});
