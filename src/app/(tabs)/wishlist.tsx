import { router } from 'expo-router';

import { EmptyState, ErrorState } from '../../components/EmptyState';
import { PageHeader } from '../../components/layout';
import { ShelfList } from '../../components/ShelfList';
import { SignInPrompt } from '../../components/SignInPrompt';
import { useAuth } from '../../lib/auth';
import { useShelf } from '../../lib/useShelf';

export default function WishlistScreen() {
  const { session } = useAuth();
  const { items, loading, error, reload } = useShelf(session?.user.id, 'wishlist');

  if (!session) return <SignInPrompt what="your wishlist" title="Wishlist" />;
  if (error) return <ErrorState title="Couldn't load your wishlist" error={error} onRetry={reload} />;
  return (
    <ShelfList
      items={items}
      loading={loading}
      onRefresh={reload}
      header={
        <PageHeader
          title="Wishlist"
          subtitle={items.length ? `${items.length} ${items.length === 1 ? 'book' : 'books'} you'd like to own` : null}
        />
      }
      emptyText="Nothing on your wishlist yet. Add books from search or a scan."
      empty={
        <EmptyState
          icon="heart-outline"
          title="Nothing on your wishlist yet"
          text="Add books from search or a scan."
          action={{ label: 'Search for a book', onPress: () => router.navigate('/search') }}
        />
      }
    />
  );
}
