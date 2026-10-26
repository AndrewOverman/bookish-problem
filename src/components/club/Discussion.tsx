import Ionicons from '@expo/vector-icons/Ionicons';
import { useState } from 'react';
import { Keyboard, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { MAX_POST_LENGTH, shortDate, type Post } from '../../lib/clubs';
import { friendlyError } from '../../lib/errors';
import { profileName } from '../../lib/profile';
import { Avatar } from '../Avatar';
import { colors, radius, typeScale, ui } from '../theme';

type Props = {
  posts: Post[];
  userId: string;
  /** Owners can remove anyone's post. */
  isOwner: boolean;
  onPost: (body: string) => Promise<void>;
  onDelete: (post: Post) => void;
  /** Shows only the latest few posts until "See all" is tapped, so the rest of the page stays near (phones). */
  previewCount?: number;
};

function postTime(iso: string, now = new Date()) {
  const d = new Date(iso);
  return `${shortDate(d, now)}, ${d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })}`;
}

/** The club's conversation about the book it's reading, oldest first, with a box to add to it. */
export function Discussion({ posts, userId, isOwner, onPost, onDelete, previewCount }: Props) {
  const [draft, setDraft] = useState('');
  const [expanded, setExpanded] = useState(false);
  const hidden = previewCount && !expanded ? Math.max(0, posts.length - previewCount) : 0;
  const shown = hidden ? posts.slice(hidden) : posts;
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const text = draft.trim();

  const send = async () => {
    if (!text || sending) return;
    setSending(true);
    setError(null);
    try {
      await onPost(text);
      setDraft('');
      Keyboard.dismiss();
    } catch (e) {
      setError(friendlyError(e));
    } finally {
      setSending(false);
    }
  };

  return (
    <View style={[ui.card, styles.card]}>
      {posts.length === 0 ? <Text style={ui.subtitle}>No posts yet. Share a first thought, or a favourite line.</Text> : null}
      {hidden ? (
        <Pressable onPress={() => setExpanded(true)} accessibilityRole="button" style={styles.seeAll}>
          <Text style={styles.seeAllText}>
            See all {posts.length} posts
          </Text>
        </Pressable>
      ) : null}
      {shown.map((post) => (
        <View key={post.id} style={styles.post}>
          <Avatar url={post.profile.avatar_url} name={profileName(post.profile)} size={30} />
          <View style={styles.postText}>
            <Text style={styles.meta}>
              <Text style={styles.author}>{post.user_id === userId ? 'You' : profileName(post.profile)}</Text>
              {'  '}
              {postTime(post.created_at)}
            </Text>
            <Text style={ui.body}>{post.body}</Text>
          </View>
          {post.user_id === userId || isOwner ? (
            <Pressable
              onPress={() => onDelete(post)}
              accessibilityRole="button"
              accessibilityLabel="Delete post"
              style={styles.delete}
            >
              <Ionicons name="trash-outline" size={16} color={colors.muted} />
            </Pressable>
          ) : null}
        </View>
      ))}
      <View style={styles.compose}>
        <TextInput
          style={[ui.input, styles.input]}
          value={draft}
          onChangeText={setDraft}
          placeholder="Write something about the book"
          placeholderTextColor={colors.muted}
          multiline
          maxLength={MAX_POST_LENGTH}
          accessibilityLabel="New post"
        />
        <Pressable
          onPress={send}
          disabled={!text || sending}
          accessibilityRole="button"
          accessibilityLabel="Post"
          accessibilityState={{ disabled: !text || sending }}
          style={[styles.send, (!text || sending) && styles.sendOff]}
        >
          <Ionicons name="send" size={18} color={colors.primaryText} />
        </Pressable>
      </View>
      {error ? <Text style={styles.error}>{error}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { gap: 14, padding: 16 },
  post: { flexDirection: 'row', gap: 10, alignItems: 'flex-start' },
  postText: { flex: 1, gap: 2 },
  meta: { fontSize: typeScale.fine, color: colors.muted },
  author: { fontSize: typeScale.body, fontWeight: '700', color: colors.text },
  compose: { flexDirection: 'row', alignItems: 'flex-end', gap: 8 },
  input: { flex: 1, minHeight: 44, maxHeight: 140 },
  send: {
    width: 44,
    height: 44,
    borderRadius: radius.round,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sendOff: { opacity: 0.4 },
  error: { color: colors.danger, fontSize: typeScale.body },
  // A 44-point target that doesn't push the post apart.
  delete: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center', margin: -14 },
  seeAll: { alignSelf: 'flex-start', minHeight: 32, justifyContent: 'center' },
  seeAllText: { color: colors.primary, fontWeight: '600', fontSize: typeScale.body },
});
