import { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { getLoanHistory, type PastLoan } from '../../lib/loans';
import type { UserBook } from '../../lib/types';
import { colors, typeScale, ui } from '../theme';

/**
 * Who has borrowed this copy before. Reloads when a loan ends, since that's when a new entry
 * appears. Hidden if the history can't be read (the database update isn't installed yet).
 */
export function LoanHistory({ item }: { item: UserBook }) {
  const [past, setPast] = useState<PastLoan[] | null>(null);
  const onLoan = !!item.on_loan;

  useEffect(() => {
    let live = true;
    getLoanHistory(item.id)
      .then((rows) => live && setPast(rows))
      .catch(() => live && setPast(null));
    return () => {
      live = false;
    };
  }, [item.id, onLoan]);

  if (!past) return null;
  return (
    <View style={styles.section} testID="loan-history">
      <Text style={styles.label}>Past loans</Text>
      {past.length === 0 ? (
        <Text style={styles.muted}>No past loans yet. Books you lend show up here once they’re back.</Text>
      ) : (
        past.map((loan) => (
          <View key={loan.id} style={ui.row}>
            <Text style={styles.borrower}>{loan.borrower}</Text>
            <Text style={styles.muted}>
              Lent {loan.lent_on}, back {loan.returned_on}
            </Text>
          </View>
        ))
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  section: { gap: 4 },
  label: { fontSize: typeScale.body, fontWeight: '600', color: colors.text, marginBottom: 4 },
  borrower: { fontSize: typeScale.body, fontWeight: '600', color: colors.text },
  muted: { fontSize: typeScale.body, color: colors.muted },
});
