import { Stack, useLocalSearchParams } from 'expo-router';
import { ScrollView, StyleSheet, Text, View } from 'react-native';

import { pageStyle, useIsWide } from '../../components/layout';
import { colors, fonts, typeScale, ui } from '../../components/theme';
import { LEGAL_TITLES, LEGAL_UPDATED, legalSections, type LegalPage } from '../../lib/legal';

const PAGES = Object.keys(LEGAL_TITLES) as LegalPage[];

/** Terms of Service, Privacy Policy and Refund Policy. */
export default function LegalScreen() {
  const { page } = useLocalSearchParams<{ page: string }>();
  const wide = useIsWide();
  if (!PAGES.includes(page as LegalPage)) return <Text style={ui.empty}>This page doesn’t exist.</Text>;
  const legal = page as LegalPage;

  return (
    <ScrollView style={ui.screen} contentContainerStyle={[ui.content, pageStyle('narrow', wide), styles.content]}>
      <Stack.Screen options={{ title: LEGAL_TITLES[legal] }} />
      <Text style={styles.title} accessibilityRole="header">
        {LEGAL_TITLES[legal]}
      </Text>
      <Text style={ui.subtitle}>Last updated {LEGAL_UPDATED}</Text>
      {legalSections(legal).map((s) => (
        <View key={s.heading} style={styles.section}>
          <Text style={styles.heading} accessibilityRole="header">
            {s.heading}
          </Text>
          {s.paragraphs.map((p) => (
            <Text key={p} style={styles.paragraph}>
              {p}
            </Text>
          ))}
        </View>
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { gap: 12, paddingBottom: 48 },
  title: { ...fonts.title, fontSize: typeScale.page, lineHeight: 34, color: colors.text },
  section: { gap: 8, marginTop: 8 },
  heading: { fontSize: typeScale.item, fontWeight: '700', color: colors.text },
  paragraph: { fontSize: typeScale.body, lineHeight: 24, color: colors.text },
});
