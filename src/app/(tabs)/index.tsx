import { StyleSheet, Text } from 'react-native';

import { Bookshelf } from '../../components/bookshelf/Bookshelf';
import { Page, PageHeader, useIsWide } from '../../components/layout';
import { SignInPrompt } from '../../components/SignInPrompt';
import { ui } from '../../components/theme';
import { useAuth } from '../../lib/auth';
import { useShelfDisplay } from '../../lib/preferences';
import { useShelf } from '../../lib/useShelf';

export default function LibraryScreen() {
  const { session } = useAuth();
  const { items, loading, error, reload } = useShelf(session?.user.id, 'library');
  const { display } = useShelfDisplay(session?.user.id);
  const wide = useIsWide();

  if (!session) return <SignInPrompt what="your library" title="Library" />;
  if (error) return <Text style={ui.empty}>{error}</Text>;
  return (
    // On wide screens the bookcase stands centered under the page title instead of filling the window.
    <Page width="wide" style={[styles.page, wide && styles.widePage]}>
      <PageHeader
        title="Library"
        subtitle={items.length ? `${items.length} ${items.length === 1 ? 'book' : 'books'} on your shelves` : null}
      />
      <Bookshelf
        items={items}
        loading={loading}
        onRefresh={reload}
        display={display}
        showStatusFilter
        statusOwner={{ id: session.user.id, editable: true }}
        fitContent={wide}
        emptyText="Your library is empty. Scan a barcode or search to add your first book."
      />
    </Page>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1 },
  widePage: { paddingBottom: 32 },
});
