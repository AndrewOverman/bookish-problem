import Ionicons from '@expo/vector-icons/Ionicons';
import { useEffect, useRef, useState } from 'react';
import {
  AccessibilityInfo,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  useWindowDimensions,
} from 'react-native';

import { friendlyError } from '../../lib/errors';
import { PlusUpsell } from '../PlusUpsell';
import { addTag, findTag, MAX_TAG_LENGTH, MAX_TAGS, normalizeTag, suggestTags, tagTone } from '../../lib/tags';
import { colors, radius, typeScale } from '../theme';

const UNDO_MS = 5000;
const FLASH_MS = 1200;
// The character count appears once a tag gets this close to the limit.
const COUNT_FROM = MAX_TAG_LENGTH - 10;
// From this width the sheet becomes a centred dialog instead of rising from the bottom.
const WIDE = 600;

type Props = {
  tags: string[];
  editable: boolean;
  /** Tag lists from the collector's other books, for suggestions. */
  libraryTags?: string[][];
  /** Saves the whole list. The editor shows changes at once and puts them back if this throws. */
  onSave: (tags: string[]) => Promise<void>;
  /** Tags allowed on this book: 10, or 3 on the free plan. */
  maxTags?: number;
};

/** A book's tags as coloured chips: + opens a sheet to type tags or pick ideas, × removes, Undo takes it back. */
export function TagEditor({ tags: savedTags, editable, libraryTags = [], onSave, maxTags = MAX_TAGS }: Props) {
  const [tags, setTags] = useState(savedTags);
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState('');
  const [message, setMessage] = useState<{ text: string; error?: boolean } | null>(null);
  const [removed, setRemoved] = useState<{ tag: string; index: number } | null>(null);
  const [flash, setFlash] = useState<string | null>(null);
  const wide = useWindowDimensions().width >= WIDE;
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
        setMessage({ text: `Couldn’t save tags. ${friendlyError(e)}`, error: true });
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
        next = addTag(next, text, maxTags);
      } catch (e) {
        setMessage({ text: friendlyError(e), error: true });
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
    if (!normalizeTag(draft)) return;
    if (add(draft)) setDraft('');
    // Stay in the box so several tags can go in one after another.
    input.current?.focus();
  }

  function pickSuggestion(tag: string) {
    if (!add(tag)) return;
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

  function openSheet() {
    setOpen(true);
    setMessage(null);
    setRemoved(null);
  }

  function closeSheet() {
    setOpen(false);
    setDraft('');
    setMessage(null);
  }

  function remove(tag: string) {
    const index = tags.indexOf(tag);
    save(tags.filter((t) => t !== tag));
    setRemoved({ tag, index });
    setMessage(null);
    AccessibilityInfo.announceForAccessibility(`Removed tag ${tag}`);
  }

  function undo() {
    if (!removed || tags.length >= maxTags) return;
    const next = [...tags];
    next.splice(Math.min(removed.index, next.length), 0, removed.tag);
    save(next);
    setRemoved(null);
  }

  const full = tags.length >= maxTags;
  // The free plan's limit: the way past it is Plus, not removing a tag.
  const freeLimit = maxTags < MAX_TAGS;
  const suggestions = open && !full ? suggestTags(tags, libraryTags, draft, 8) : [];
  const fromLibrary = libraryTags.some((list) => list.length > 0);
  const typed = normalizeTag(draft);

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

  // Undo, errors and limits, shown under whichever set of chips is on screen.
  const feedback = removed ? (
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
  ) : full && freeLimit ? (
    <PlusUpsell compact text={`The free plan allows ${maxTags} tags per book; Plus allows ${MAX_TAGS}.`} />
  ) : full ? (
    <Text style={styles.hint}>That’s the most a book can have. Remove one to add another.</Text>
  ) : null;

  const count = (
    <Text style={[styles.count, full && styles.countFull]} accessibilityLabel={`${tags.length} of ${Math.max(maxTags, tags.length)} tags used`}>
      {tags.length}/{Math.max(maxTags, tags.length)}
    </Text>
  );

  return (
    <View style={styles.wrap}>
      <View style={styles.labelRow}>
        <Text style={styles.label}>Tags</Text>
        {count}
      </View>

      <View style={styles.chips}>
        {tags.map((t) => (
          <TagChip key={t} tag={t} onRemove={() => remove(t)} />
        ))}
        {full ? null : (
          <Pressable
            onPress={openSheet}
            accessibilityRole="button"
            accessibilityLabel="Add a tag"
            style={({ pressed }) => [styles.addChip, pressed && styles.pressed]}
          >
            <Ionicons name="add" size={16} color={colors.primary} />
            <Text style={styles.addText}>{tags.length ? 'Add' : 'Add a tag'}</Text>
          </Pressable>
        )}
      </View>

      {open ? null : feedback}

      <Modal visible={open} transparent animationType={wide ? 'fade' : 'slide'} onRequestClose={closeSheet}>
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          style={[styles.backdrop, wide && styles.backdropWide]}
        >
          <Pressable style={StyleSheet.absoluteFill} onPress={closeSheet} accessibilityRole="button" accessibilityLabel="Close" />
          <View style={[styles.sheet, wide && styles.sheetWide]} accessibilityViewIsModal>
            {wide ? null : <View style={styles.grabber} />}
            <View style={styles.sheetHeader}>
              <Text style={styles.sheetTitle} accessibilityRole="header">
                Add tags
              </Text>
              {count}
              <Pressable onPress={closeSheet} accessibilityRole="button" accessibilityLabel="Done" hitSlop={10} style={styles.done}>
                <Text style={styles.doneText}>Done</Text>
              </Pressable>
            </View>

            <View style={[styles.field, full && styles.fieldDisabled]}>
              <Ionicons name="pricetag-outline" size={18} color={colors.muted} />
              <TextInput
                ref={input}
                autoFocus
                style={styles.fieldInput}
                value={draft}
                onChangeText={changeDraft}
                onSubmitEditing={commitDraft}
                submitBehavior="submit"
                // react-native-web only reads the older prop; without it return leaves the box on web.
                blurOnSubmit={false}
                returnKeyType="done"
                autoCapitalize="none"
                autoCorrect={false}
                editable={!full}
                maxLength={MAX_TAG_LENGTH}
                placeholder={full ? `This book has ${tags.length} tags` : 'Type a tag, like signed'}
                placeholderTextColor={colors.muted}
                accessibilityLabel="New tag"
                accessibilityHint="Press return to add it. Commas separate tags."
              />
              {draft.length >= COUNT_FROM ? <Text style={styles.charCount}>{MAX_TAG_LENGTH - draft.length}</Text> : null}
              <Pressable
                onPress={commitDraft}
                disabled={!typed}
                accessibilityRole="button"
                accessibilityLabel={typed ? `Add tag ${typed}` : 'Add tag'}
                accessibilityState={{ disabled: !typed }}
                style={[styles.fieldButton, !typed && styles.fieldButtonOff]}
              >
                <Text style={styles.fieldButtonText}>Add</Text>
              </Pressable>
            </View>

            <ScrollView style={styles.sheetBody} contentContainerStyle={styles.sheetBodyContent} keyboardShouldPersistTaps="handled">
              {tags.length ? (
                <View style={styles.section}>
                  <Text style={styles.sectionLabel}>On this book</Text>
                  <View style={styles.chips}>
                    {tags.map((t) => (
                      <TagChip key={t} tag={t} highlighted={flash === t} onRemove={() => remove(t)} />
                    ))}
                  </View>
                </View>
              ) : null}

              {suggestions.length ? (
                <View style={styles.section}>
                  <Text style={styles.sectionLabel}>{typed ? 'Matching tags' : fromLibrary ? 'Your tags' : 'Ideas'}</Text>
                  <View style={styles.chips}>
                    {suggestions.map((s) => (
                      <Pressable
                        key={s}
                        onPress={() => pickSuggestion(s)}
                        accessibilityRole="button"
                        accessibilityLabel={`Add tag ${s}`}
                        style={({ pressed }) => [styles.suggestion, pressed && styles.pressed]}
                      >
                        <Ionicons name="add" size={15} color={tagTone(s).text} />
                        <Text style={styles.suggestionText}>{s}</Text>
                      </Pressable>
                    ))}
                  </View>
                </View>
              ) : typed && !full ? (
                <Text style={styles.hint}>Press return to add “{typed}”.</Text>
              ) : null}

              {feedback}
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
      </Modal>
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
  label: { fontSize: typeScale.body, fontWeight: '600', color: colors.text },
  count: { fontSize: typeScale.fine, color: colors.muted, fontVariant: ['tabular-nums'] },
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
  chipText: { fontSize: typeScale.body, fontWeight: '600', flexShrink: 1 },
  remove: {
    width: 26,
    height: 26,
    borderRadius: radius.round,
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
  pressed: { backgroundColor: colors.tint },
  addText: { color: colors.primary, fontSize: typeScale.body, fontWeight: '600' },
  backdrop: { flex: 1, justifyContent: 'flex-end', backgroundColor: colors.scrim },
  backdropWide: { justifyContent: 'center', alignItems: 'center', padding: 24 },
  sheet: {
    backgroundColor: colors.background,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    paddingHorizontal: 20,
    paddingTop: 8,
    paddingBottom: 32,
    gap: 16,
    maxHeight: '85%',
  },
  sheetWide: { width: '100%', maxWidth: 480, borderRadius: radius.card, paddingTop: 20, paddingBottom: 20 },
  grabber: { alignSelf: 'center', width: 40, height: 5, borderRadius: 3, backgroundColor: colors.border },
  sheetHeader: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  sheetTitle: { flex: 1, fontSize: typeScale.section, fontWeight: '700', color: colors.text },
  done: { paddingHorizontal: 4, paddingVertical: 4 },
  doneText: { color: colors.primary, fontSize: typeScale.item, fontWeight: '700' },
  field: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    height: 48,
    paddingLeft: 14,
    paddingRight: 5,
    borderRadius: radius.round,
    borderWidth: 1.5,
    borderColor: colors.primary,
    backgroundColor: colors.surface,
  },
  fieldDisabled: { borderColor: colors.border, opacity: 0.7 },
  // The field's own border shows focus, so web's default outline is dropped.
  fieldInput: { flex: 1, minWidth: 0, fontSize: typeScale.input, color: colors.text, paddingVertical: 0, outlineWidth: 0 },
  charCount: { fontSize: typeScale.fine, color: colors.muted, fontVariant: ['tabular-nums'] },
  fieldButton: { height: 36, paddingHorizontal: 16, borderRadius: radius.round, backgroundColor: colors.primary, justifyContent: 'center' },
  fieldButtonOff: { opacity: 0.35 },
  fieldButtonText: { color: colors.primaryText, fontSize: typeScale.body, fontWeight: '700' },
  sheetBody: { flexGrow: 0 },
  sheetBodyContent: { gap: 18 },
  section: { gap: 8 },
  sectionLabel: { fontSize: typeScale.fine, fontWeight: '600', color: colors.muted },
  suggestion: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    height: CHIP_HEIGHT,
    borderRadius: CHIP_HEIGHT / 2,
    paddingLeft: 10,
    paddingRight: 14,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  suggestionText: { fontSize: typeScale.body, color: colors.text },
  hint: { fontSize: typeScale.fine, color: colors.muted },
  quiet: { fontSize: typeScale.body, color: colors.muted },
  error: { color: colors.danger },
  undoBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    backgroundColor: colors.ink,
    borderRadius: radius.small,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  undoText: { color: colors.paper, fontSize: typeScale.body, flexShrink: 1 },
  undoAction: { color: colors.brass, fontSize: typeScale.body, fontWeight: '700' },
});
