import { Text } from 'react-native';

import { Bookshelf } from '../../components/bookshelf/Bookshelf';
import { SignInPrompt } from '../../components/SignInPrompt';
import { ui } from '../../components/theme';
import { useAuth } from '../../lib/auth';
import { useShelfDisplay } from '../../lib/preferences';
import { useShelf } from '../../lib/useShelf';

export default function LibraryScreen() {
  const { session } = useAuth();
  const { items, loading, error, reload } = useShelf(session?.user.id, 'library');
  const { display } = useShelfDisplay(session?.user.id);

  if (!session) return <SignInPrompt what="your library" />;
  if (error) return <Text style={ui.empty}>{error}</Text>;
  return (
    <Bookshelf
      items={items}
      loading={loading}
      onRefresh={reload}
      display={display}
      showStatusFilter
      emptyText="Your library is empty. Scan a barcode or search to add your first book."
    />
  );
}
