import { Text } from 'react-native';

import { ShelfList } from '../../components/ShelfList';
import { SignInPrompt } from '../../components/SignInPrompt';
import { ui } from '../../components/theme';
import { useAuth } from '../../lib/auth';
import { useShelf } from '../../lib/useShelf';

export default function LibraryScreen() {
  const { session } = useAuth();
  const { items, loading, error, reload } = useShelf(session?.user.id, 'library');

  if (!session) return <SignInPrompt what="your library" />;
  if (error) return <Text style={ui.empty}>{error}</Text>;
  return (
    <ShelfList
      items={items}
      loading={loading}
      onRefresh={reload}
      showStatusFilter
      emptyText="Your library is empty. Scan a barcode or search to add your first book."
    />
  );
}
