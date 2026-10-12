import { router } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, FlatList, Text, TextInput, View } from 'react-native';

import { BookRow } from '../../components/BookRow';
import { colors, ui } from '../../components/theme';
import { normalizeIsbn, searchWorks } from '../../lib/bookApi';
import type { Work } from '../../lib/types';

export default function SearchScreen() {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<Work[]>([]);
  const [loading, setLoading] = useState(false);
  const [searched, setSearched] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function run() {
    const isbn = normalizeIsbn(query);
    if (isbn) {
      router.push({ pathname: '/book/[isbn]', params: { isbn } });
      return;
    }
    setLoading(true);
    setError(null);
    try {
      setResults(await searchWorks(query));
    } catch {
      setError("Couldn't reach Open Library. Check your connection and try again.");
    } finally {
      setLoading(false);
      setSearched(true);
    }
  }

  return (
    <View style={ui.screen}>
      <View style={{ padding: 12 }}>
        <TextInput
          style={ui.input}
          placeholder="Title, author or ISBN"
          placeholderTextColor={colors.muted}
          value={query}
          onChangeText={setQuery}
          onSubmitEditing={run}
          returnKeyType="search"
          autoCorrect={false}
        />
      </View>
      {loading ? (
        <ActivityIndicator style={{ marginTop: 32 }} color={colors.primary} />
      ) : (
        <FlatList
          data={results}
          keyExtractor={(w) => w.key}
          ListEmptyComponent={
            <Text style={ui.empty}>{error ?? (searched ? 'No books found.' : 'Search millions of books on Open Library.')}</Text>
          }
          renderItem={({ item }) => (
            <BookRow
              title={item.title}
              authors={item.authors}
              coverUrl={item.coverUrl}
              meta={[item.firstPublishYear, `${item.editionCount} editions`].filter(Boolean).join(' · ')}
              onPress={() =>
                router.push({
                  pathname: '/work/[key]',
                  params: { key: item.key, title: item.title, authors: item.authors.join('|') },
                })
              }
            />
          )}
        />
      )}
    </View>
  );
}
