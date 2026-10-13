import Ionicons from '@expo/vector-icons/Ionicons';
import { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { addTag, findTag, MAX_TAG_LENGTH, MAX_TAGS, normalizeTag, suggestTags, tagTone } from '../../lib/tags';
import { colors } from '../theme';

const UNDO_MS = 5000;
const FLASH_MS = 1200;
// The character count appears once a tag gets this close to the limit.
const COUNT_FROM = MAX_TAG_LENGTH - 10;

type Props = {
  tags: string[];
  editable: boolean;
  /** Tag lists from the collector's other books, for suggestions. */
  libraryTags?: string[][];
  /** Saves the whole list. The editor shows changes at once and puts them back if this throws. */
  onSave: (tags: string[]) => Promise<void>;
};

/** A book's tags as coloured chips: tap + to add (with suggestions), × to remove, Undo to take it back. */
export function TagEditor({ tags: savedTags, editable, libraryTags = [], onSave }: Props) {
  const [tags, setTags] = useState(savedTags);
  const [composing, setComposing] = useState(false);
  const [draft, setDraft] = useState('');
  const [message, setMessage] = useState<{ text: string; error?: boolean } | null>(null);
  const [removed, setRemoved] = useState<{ tag: string; index: number } | null>(null);
  const [flash, setFlash] = useState<string | null>(null);
  const input = useRef<TextInput>(null);
  const confirmed = useRef(savedTags);
  const pending = useRef(0);
  const queue = useRef(Promise.resolve());

  // Follow the saved list when it changes elsewhere, but never while our own saves are in flight.
  const savedKey = savedTags.join('\u0000');
  useEffect(() => {
    confirmed.current = savedTags;
    if (pending.current === 0) setTags(savedTags);
    // savedKey stands in for savedTags, which is a new array on every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [savedKey]);

  useEffect(() => {
    if (!removed) return;
    const t = setTimeout(() => setRemoved(null), UNDO_MS);
    return () => clearTimeout(t);
  }, [removed]);

  useEffect(() => {
    if (!flash) return;
    const t = setTimeout(() => setFlash(null), FLASH_MS);
    return () => clearTimeout(t);
  }, [flash]);

  function save(next: string[]) {
    setTags(next);
    pending.current += 1;
    queue.current = queue.current
      .then(() => onSave(next))
      .then(() => {
        confirmed.current = next;
      })
      .catch((e) => {
        setTags(confirmed.current);
        setRemoved(null);
        setMessage({ text: `Couldn’t save tags. ${e instanceof Error ? e.message : String(e)}`, error: true });
      })
      .finally(() => {
        pending.current -= 1;
      });
  }

  /** Adds one or more typed tags. Returns false when one didn't fit, so the draft is kept. */
  function add(...texts: string[]): boolean {
    let next = tags;
    for (const text of texts) {
      const existing = findTag(next, text);
      if (existing) {
        setFlash(existing);
        setMessage({ text: `“${existing}” is already on this book.` });
        continue;
      }
      try {
        next = addTag(next, text);
      } catch (e) {
        setMessage({ text: e instanceof Error ? e.message : String(e), error: true });
        if (next !== tags) save(next);
        return false;
      }
    }
    if (next === tags) return true;
    setMessage(null);
    setRemoved(null);
    save(next);
    AccessibilityInfo.announceForAccessibility(`Added tag ${next[next.length - 1]}`);
    return true;
  }

  function commitDraft() {
    if (!normalizeTag(draft)) {
      closeComposer();
      return;
    }
    if (add(draft)) setDraft('');
    // Stay open so several tags can go in one after another.
    input.current?.focus();
  }

  function pickSuggestion(tag: string) {
    if (!add(tag) || !composing) return;
    setDraft('');
    input.current?.focus();
  }

  function changeDraft(text: string) {
    // A comma finishes the tag before it, like most tag fields.
    if (text.includes(',')) {
      const parts = text.split(',');
      const rest = parts.pop() ?? '';
      add(...parts.filter((part) => normalizeTag(part)));
      setDraft(rest.trimStart());
      return;
    }
    setDraft(text);
    if (message && !message.error) setMessage(null);
  }

  function openComposer() {
    setComposing(true);
    setMessage(null);
  }

  function closeComposer() {
    setComposing(false);
    setDraft('');
  }

  function remove(tag: string) {
    const index = tags.indexOf(tag);
    save(tags.filter((t) => t !== tag));
    setRemoved({ tag, index });
    setMessage(null);
    AccessibilityInfo.announceForAccessibility(`Removed tag ${tag}`);
  }

  function undo() {
    if (!removed || tags.length >= MAX_TAGS) return;
    const next = [...tags];
    next.splice(Math.min(removed.index, next.length), 0, removed.tag);
    save(next);
    setRemoved(null);
  }

  const full = tags.length >= MAX_TAGS;
  const showSuggestions = editable && !full && (composing || tags.length === 0);
  const suggestions = showSuggestions ? suggestTags(tags, libraryTags, composing ? draft : '') : [];
  const fromLibrary = libraryTags.some((list) => list.length > 0);

  if (!editable) {
    return (
      <View style={styles.wrap}>
        <Text style={styles.label}>Tags</Text>
        {tags.length ? (
          <View style={styles.chips}>
            {tags.map((t) => (
              <TagChip key={t} tag={t} />
            ))}
          </View>
        ) : (
          <Text style={styles.quiet}>No tags yet.</Text>
        )}
      </View>
    );
  }

  return (
    <View style={styles.wrap}>
      <View style={styles.labelRow}>
        <Text style={styles.label}>Tags</Text>
        <Text style={[styles.count, full && styles.countFull]} accessibilityLabel={`${tags.length} of ${MAX_TAGS} tags used`}>
          {tags.length}/{MAX_TAGS}
        </Text>
      </View>

      <View style={styles.chips}>
        {tags.map((t) => (
          <TagChip key={t} tag={t} highlighted={flash === t} onRemove={() => remove(t)} />
        ))}

        {full ? null : composing ? (
          <View style={styles.composer}>
            <TextInput
              ref={input}
              autoFocus
              style={styles.composerInput}
              value={draft}
              onChangeText={changeDraft}
              onSubmitEditing={commitDraft}
              submitBehavior="submit"
              // react-native-web only reads the older prop; without it return closes the field on web.
              blurOnSubmit={false}
              returnKeyType="done"
              autoCapitalize="none"
              autoCorrect={false}
              maxLength={MAX_TAG_LENGTH}
              placeholder="New tag"
              placeholderTextColor={colors.muted}
              accessibilityLabel="New tag"
              accessibilityHint="Press return to add it"
              onKeyPress={(e) => {
                if (e.nativeEvent.key === 'Escape') closeComposer();
              }}
              onBlur={() => {
                if (!normalizeTag(draft)) closeComposer();
              }}
            />
            {draft.length >= COUNT_FROM ? (
              <Text style={styles.charCount}>{MAX_TAG_LENGTH - draft.length}</Text>
            ) : null}
            <Pressable
              onPress={commitDraft}
              accessibilityRole="button"
              accessibilityLabel={normalizeTag(draft) ? `Add tag ${normalizeTag(draft)}` : 'Done adding tags'}
              hitSlop={10}
              style={styles.composerButton}
            >
              <Ionicons name={normalizeTag(draft) ? 'checkmark' : 'close'} size={16} color={colors.primaryText} />
            </Pressable>
          </View>
        ) : (
          <Pressable
            onPress={openComposer}
            accessibilityRole="button"
            accessibilityLabel="Add a tag"
            style={({ pressed }) => [styles.addChip, pressed && styles.addChipPressed]}
          >
            <Ionicons name="add" size={16} color={colors.primary} />
            <Text style={styles.addText}>{tags.length ? 'Add' : 'Add a tag'}</Text>
          </Pressable>
        )}
      </View>

      {suggestions.length ? (
        <View style={styles.suggestions}>
          <Text style={styles.hint}>
            {composing && draft ? 'Matching tags' : fromLibrary ? 'Your tags' : 'Ideas'}
          </Text>
          <View style={styles.chips}>
            {suggestions.map((s) => (
              <Pressable
                key={s}
                onPress={() => pickSuggestion(s)}
                accessibilityRole="button"
                accessibilityLabel={`Add tag ${s}`}
                style={({ pressed }) => [styles.suggestion, pressed && styles.addChipPressed]}
              >
                <View style={[styles.dot, { backgroundColor: tagTone(s).text }]} />
                <Text style={styles.suggestionText}>{s}</Text>
              </Pressable>
            ))}
          </View>
        </View>
      ) : null}

      {removed ? (
        <View style={styles.undoBar} accessibilityLiveRegion="polite">
          <Text style={styles.undoText} numberOfLines={1}>
            Removed “{removed.tag}”
          </Text>
          <Pressable onPress={undo} accessibilityRole="button" accessibilityLabel={`Undo removing ${removed.tag}`} hitSlop={10}>
            <Text style={styles.undoAction}>Undo</Text>
          </Pressable>
        </View>
      ) : message ? (
        <Text style={[styles.hint, message.error && styles.error]} accessibilityLiveRegion="polite">
          {message.text}
        </Text>
      ) : full ? (
        <Text style={styles.hint}>That’s the most a book can have. Remove one to add another.</Text>
      ) : null}
    </View>
  );
}

/** One tag. With `onRemove` it gets a × button. Also used read-only for friends’ books. */
export function TagChip({ tag, highlighted, onRemove }: { tag: string; highlighted?: boolean; onRemove?: () => void }) {
  const tone = tagTone(tag);
  return (
    <View
      style={[styles.chip, { backgroundColor: tone.background }, onRemove && styles.chipEditable, highlighted && { borderColor: tone.text }]}
      accessible={!onRemove}
      accessibilityLabel={onRemove ? undefined : `Tag ${tag}`}
    >
      <Text style={[styles.chipText, { color: tone.text }]} numberOfLines={1}>
        {tag}
      </Text>
      {onRemove ? (
        <Pressable
          onPress={onRemove}
          accessibilityRole="button"
          accessibilityLabel={`Remove tag ${tag}`}
          hitSlop={10}
          style={({ pressed }) => [styles.remove, pressed && { backgroundColor: tone.text + '22' }]}
        >
          <Ionicons name="close" size={14} color={tone.text} />
        </Pressable>
      ) : null}
    </View>
  );
}

const CHIP_HEIGHT = 34;

const styles = StyleSheet.create({
  wrap: { gap: 10 },
  labelRow: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between' },
  label: { fontSize: 13, fontWeight: '700', color: colors.muted, textTransform: 'uppercase', letterSpacing: 0.6 },
  count: { fontSize: 13, color: colors.muted, fontVariant: ['tabular-nums'] },
  countFull: { color: colors.primary, fontWeight: '700' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    height: CHIP_HEIGHT,
    borderRadius: CHIP_HEIGHT / 2,
    paddingHorizontal: 14,
    borderWidth: 1.5,
    borderColor: 'transparent',
    maxWidth: '100%',
  },
  chipEditable: { paddingRight: 4 },
  chipText: { fontSize: 14, fontWeight: '600', flexShrink: 1 },
  remove: {
    width: 26,
    height: 26,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
    marginLeft: 4,
  },
  addChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    height: CHIP_HEIGHT,
    borderRadius: CHIP_HEIGHT / 2,
    paddingHorizontal: 14,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: colors.brass,
  },
  addChipPressed: { backgroundColor: colors.tint },
  addText: { color: colors.primary, fontSize: 14, fontWeight: '600' },
  composer: {
    flexDirection: 'row',
    alignItems: 'center',
    height: CHIP_HEIGHT,
    borderRadius: CHIP_HEIGHT / 2,
    paddingLeft: 14,
    paddingRight: 4,
    borderWidth: 1.5,
    borderColor: colors.primary,
    backgroundColor: colors.surface,
    minWidth: 160,
    flexGrow: 1,
    maxWidth: 320,
  },
  // The chip's own border shows focus, so web's default outline is dropped.
  composerInput: { flex: 1, fontSize: 15, color: colors.text, paddingVertical: 0, minWidth: 60, outlineWidth: 0 },
  charCount: { fontSize: 12, color: colors.muted, marginHorizontal: 6, fontVariant: ['tabular-nums'] },
  composerButton: {
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  suggestions: { gap: 6 },
  suggestion: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    height: 30,
    borderRadius: 15,
    paddingHorizontal: 12,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  dot: { width: 8, height: 8, borderRadius: 4 },
  suggestionText: { fontSize: 13, color: colors.text },
  hint: { fontSize: 13, color: colors.muted },
  quiet: { fontSize: 15, color: colors.muted },
  error: { color: colors.danger },
  undoBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    backgroundColor: colors.ink,
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  undoText: { color: colors.paper, fontSize: 14, flexShrink: 1 },
  undoAction: { color: colors.brass, fontSize: 14, fontWeight: '700' },
});
