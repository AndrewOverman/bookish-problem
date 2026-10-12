import { Text } from 'react-native';

import { ShelfList } from '../../components/ShelfList';
import { SignInPrompt } from '../../components/SignInPrompt';
import { ui } from '../../components/theme';
import { useAuth } from '../../lib/auth';
import { useShelf } from '../../lib/useShelf';

export default function WishlistScreen() {
  const { session } = useAuth();
  const { items, loading, error, reload } = useShelf(session?.user.id, 'wishlist');

  if (!session) return <SignInPrompt what="your wishlist" />;
  if (error) return <Text style={ui.empty}>{error}</Text>;
  return (
    <ShelfList
      items={items}
      loading={loading}
      onRefresh={reload}
      emptyText="Nothing on your wishlist yet. Add books from search or a scan."
    />
  );
}
