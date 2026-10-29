import Ionicons from '@expo/vector-icons/Ionicons';
import * as Linking from 'expo-linking';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { AppState, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { Button } from '../components/Button';
import { pageStyle, useIsWide } from '../components/layout';
import { PlusMark } from '../components/PlusUpsell';
import { colors, fonts, typeScale, ui } from '../components/theme';
import { useAuth } from '../lib/auth';
import {
  checkoutUrl,
  formatPlanDate,
  foundingSpotsLeft,
  PLUS_FEATURES,
  PRICES,
  startTrial,
  TRIAL_DAYS,
  usePlan,
  type PlusPlan,
} from '../lib/plus';
import { friendlyError } from '../lib/errors';

/** The upgrade page: what Plus adds, the prices, the free trial, and managing a subscription. */
export default function PlusScreen() {
  const { session } = useAuth();
  const user = session?.user;
  const { plan, refresh } = usePlan(user?.id);
  const wide = useIsWide();
  const [spots, setSpots] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    foundingSpotsLeft().then(setSpots);
  }, []);

  // Coming back from checkout in another tab or app: pick up the new subscription.
  useFocusEffect(
    useCallback(() => {
      if (user) refresh().catch(() => {});
    }, [user, refresh]),
  );
  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'active' && user) refresh().catch(() => {});
    });
    return () => sub.remove();
  }, [user, refresh]);

  const subscription = plan.source === 'subscription' ? plan.subscription : null;
  const founding = spots !== null && spots > 0;
  const choices: PlusPlan[] = [founding ? 'founding' : 'yearly', 'monthly'];

  const buy = (choice: PlusPlan) => {
    if (!user) {
      router.push('/sign-in');
      return;
    }
    const url = checkoutUrl(choice, { id: user.id, email: user.email });
    if (!url) {
      setError('Checkout isn’t set up yet. Please try again later.');
      return;
    }
    setError(null);
    Linking.openURL(url);
  };

  const trial = async () => {
    if (!user) {
      router.push('/sign-in');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await startTrial(user.id);
    } catch (e) {
      setError(friendlyError(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <ScrollView style={ui.screen} contentContainerStyle={[ui.content, pageStyle('narrow', wide), styles.content]}>
      <View style={styles.hero}>
        <PlusMark />
        <Text style={styles.heroTitle}>Bookish Problem Plus</Text>
        <Text style={styles.heroText}>
          For collectors and club organizers. Everything you have now stays free; Plus adds depth.
        </Text>
      </View>

      {plan.plus ? (
        <View style={[ui.card, styles.status]} testID="plus-status">
          <View style={styles.statusRow}>
            <Ionicons name="checkmark-circle" size={22} color={colors.primary} />
            <Text style={[ui.body, { fontWeight: '700', flex: 1 }]}>
              {plan.source === 'trial' ? 'Your free trial is on' : 'You have Plus. Thank you!'}
            </Text>
          </View>
          {plan.source === 'trial' && plan.trialEndsAt ? (
            <Text style={ui.subtitle}>It ends on {formatPlanDate(plan.trialEndsAt)}. Subscribe below to keep Plus after that.</Text>
          ) : null}
          {subscription?.status === 'cancelled' && subscription.ends_at ? (
            <Text style={ui.subtitle}>Cancelled. Plus stays on until {formatPlanDate(subscription.ends_at)}.</Text>
          ) : subscription?.renews_at ? (
            <Text style={ui.subtitle}>
              {subscription.founding ? 'Founding member. ' : ''}Renews on {formatPlanDate(subscription.renews_at)}.
            </Text>
          ) : null}
          {subscription?.status === 'past_due' ? (
            <Text style={{ color: colors.danger }}>Your last payment didn’t go through. Update your card to keep Plus.</Text>
          ) : null}
          {subscription?.portal_url ? (
            <Button title="Manage subscription" variant="secondary" onPress={() => Linking.openURL(subscription.portal_url!)} />
          ) : null}
        </View>
      ) : null}

      <View style={styles.features}>
        {PLUS_FEATURES.map((f) => (
          <View key={f.title} style={styles.feature}>
            <Ionicons name={f.icon} size={22} color={colors.primary} style={{ marginTop: 1 }} />
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={[ui.body, { fontWeight: '600' }]}>{f.title}</Text>
              <Text style={ui.subtitle}>{f.detail}</Text>
            </View>
          </View>
        ))}
      </View>

      {plan.source !== 'subscription' ? (
        <>
          <View style={[styles.prices, wide && styles.pricesWide]}>
            {choices.map((choice, i) => {
              const p = PRICES[choice];
              return (
                <Pressable
                  key={choice}
                  onPress={() => buy(choice)}
                  accessibilityRole="button"
                  accessibilityLabel={`${choice === 'monthly' ? 'Monthly' : 'Yearly'}: ${p.price} a ${p.per}`}
                  style={({ pressed }) => [ui.card, styles.price, i === 0 && styles.priceBest, wide && { flex: 1 }, pressed && { opacity: 0.8 }]}
                >
                  {choice === 'founding' ? (
                    <Text style={styles.priceTag}>Founding member, {spots} of 200 left</Text>
                  ) : i === 0 ? (
                    <Text style={styles.priceTag}>Best value</Text>
                  ) : null}
                  <Text style={styles.priceLabel}>{choice === 'monthly' ? 'Monthly' : 'Yearly'}</Text>
                  <Text style={styles.priceValue}>
                    {p.price}
                    <Text style={styles.pricePer}> / {p.per}</Text>
                  </Text>
                  {choice === 'founding' ? <Text style={styles.priceWas}>Usually {PRICES.yearly.price} / year</Text> : null}
                  {p.note ? <Text style={ui.subtitle}>{p.note}</Text> : null}
                </Pressable>
              );
            })}
          </View>

          {!plan.trialUsed && !plan.plus ? (
            <Button title={`Start a ${TRIAL_DAYS}-day free trial`} variant="secondary" onPress={trial} loading={busy} />
          ) : null}
          {!plan.trialUsed && !plan.plus ? <Text style={styles.small}>No card needed. Nothing is charged when it ends.</Text> : null}
        </>
      ) : null}

      {error ? <Text style={{ color: colors.danger }}>{error}</Text> : null}

      <Text style={styles.small}>
        Payments are handled by Lemon Squeezy, which adds any sales tax at checkout. Cancel any time; Plus stays on until the
        end of the period you paid for. See the{' '}
        <Text style={styles.link} onPress={() => router.push('/legal/terms')}>
          Terms
        </Text>{' '}
        and{' '}
        <Text style={styles.link} onPress={() => router.push('/legal/refunds')}>
          Refund policy
        </Text>
        .
      </Text>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { gap: 20, paddingBottom: 48 },
  hero: { gap: 8, alignItems: 'flex-start', paddingTop: 8 },
  heroTitle: { ...fonts.title, fontSize: typeScale.page, lineHeight: 36, color: colors.text },
  heroText: { fontSize: typeScale.body, lineHeight: 23, color: colors.muted },
  status: { gap: 10 },
  statusRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  features: { gap: 14 },
  feature: { flexDirection: 'row', gap: 12 },
  prices: { gap: 12 },
  pricesWide: { flexDirection: 'row' },
  price: { gap: 4, padding: 16 },
  priceBest: { borderColor: colors.primary, borderWidth: 2 },
  priceTag: { alignSelf: 'flex-start', fontSize: typeScale.fine, fontWeight: '600', color: colors.primary },
  priceLabel: { fontSize: typeScale.body, color: colors.muted },
  priceValue: { fontSize: typeScale.page, fontWeight: '700', color: colors.text },
  pricePer: { fontSize: typeScale.body, fontWeight: '400', color: colors.muted },
  priceWas: { fontSize: typeScale.body, color: colors.muted, textDecorationLine: 'line-through' },
  small: { fontSize: typeScale.fine, lineHeight: 19, color: colors.muted },
  link: { color: colors.primary, fontWeight: '600' },
});
