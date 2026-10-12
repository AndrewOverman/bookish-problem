import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, FlatList, Text } from 'react-native';

import { BookRow } from '../../components/BookRow';
import { colors, ui } from '../../components/theme';
import { getEditions } from '../../lib/bookApi';
import type { Edition } from '../../lib/types';

export default function EditionsScreen() {
  const { key, title, authors } = useLocalSearchParams<{ key: string; title?: string; authors?: string }>();
  const [editions, setEditions] = useState<Edition[] | null>(null);
  const [error, setError] = useState<string | null>(null);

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
        <FlatList
          style={ui.screen}
          data={editions ?? []}
          keyExtractor={(e, i) => e.open_library_key ?? String(i)}
          ListHeaderComponent={
            <Text style={[ui.subtitle, { padding: 12 }]}>
              Pick the edition you own or want. Special editions are listed first.
            </Text>
          }
          ListEmptyComponent={<Text style={ui.empty}>{error ?? 'No editions found.'}</Text>}
          renderItem={({ item }) => (
            <BookRow
              title={item.title}
              authors={item.authors}
              coverUrl={item.cover_url}
              meta={[item.publisher, item.published_date, item.format, item.isbn13 ?? 'No ISBN'].filter(Boolean).join(' · ')}
              badge={item.edition_name}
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
