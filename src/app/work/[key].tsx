import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Text, View } from 'react-native';

import { AddYourselfLink } from '../../components/AddYourselfLink';
import { BookGrid } from '../../components/BookGrid';
import { BookRow } from '../../components/BookRow';
import { EmptyState } from '../../components/EmptyState';
import { DetailHeader, useDetailNav, useIsWide, type ParentPage } from '../../components/layout';
import { colors, ui } from '../../components/theme';
import { useAuth } from '../../lib/auth';
import { getEditions } from '../../lib/bookApi';
import { groupEditions } from '../../lib/edition';
import type { Edition } from '../../lib/types';
import { ownedLabel, useOwnedEditions } from '../../lib/useOwnedEditions';

/** How many editions of each kind show before "Show more". */
const STANDARD_LIMIT = 6;
const SPECIAL_LIMIT = 12;

/** Where the back button goes after opening the editions from a link. */
const SEARCH: ParentPage = { label: 'Search', href: '/search' };

export default function EditionsScreen() {
  const { key, title, authors } = useLocalSearchParams<{ key: string; title?: string; authors?: string }>();
  const [editions, setEditions] = useState<Edition[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const wide = useIsWide();
  useDetailNav(SEARCH);
  // Marks the exact edition you have, so a second copy isn't added by mistake.
  const { owned } = useOwnedEditions(useAuth().session?.user.id);
  const { standard, special } = groupEditions(editions ?? []);

  useEffect(() => {
    getEditions(key, authors ? authors.split('|') : [])
      .then(setEditions)
      .catch(() => setError("Couldn't load editions."));
  }, [key, authors]);

  return (
    <>
      <Stack.Screen options={{ title: title ?? 'Editions' }} />
      {!editions && !error ? (
        <ActivityIndicator style={{ marginTop: 32 }} color={colors.primary} />
      ) : (
        <BookGrid
          sections={[
            { title: 'Standard Editions', data: standard, limit: STANDARD_LIMIT },
            { title: 'Special Editions', data: special, limit: SPECIAL_LIMIT },
          ]}
          keyExtractor={(e, i) => e.open_library_key ?? String(i)}
          footer={<AddYourselfLink />}
          header={
            <View>
              <DetailHeader title={title ?? 'Editions'} subtitle={authors?.split('|').join(', ')} parent={SEARCH} />
              <Text style={[ui.subtitle, wide ? { paddingBottom: 12 } : { padding: 12 }]}>Pick the edition you own or want.</Text>
            </View>
          }
          empty={
            error ? (
              <EmptyState icon="cloud-offline-outline" title="Editions are unavailable" text={error} />
            ) : (
              <View>
                <EmptyState icon="albums-outline" title="No editions found" />
                <View style={{ alignItems: 'center' }}>
                  <AddYourselfLink />
                </View>
              </View>
            )
          }
          renderItem={(item, card) => (
            <BookRow
              variant={card ? 'card' : 'row'}
              title={item.title}
              authors={item.authors}
              coverUrl={item.cover_url}
              meta={[item.publisher, item.published_date, item.format, item.isbn13 ?? 'No ISBN'].filter(Boolean).join(' · ')}
              badge={item.edition_name}
              owned={item.isbn13 ? ownedLabel(owned.isbns.get(item.isbn13)) : null}
              onPress={() =>
                router.push({
                  pathname: '/book/[isbn]',
                  params: { isbn: item.isbn13 ?? item.open_library_key ?? 'unknown', edition: JSON.stringify(item) },
                })
              }
            />
          )}
        />
      )}
    </>
  );
}
