// Limits match the user_books_tags_valid check in migration 0004.
export const MAX_TAGS = 10;
export const MAX_TAG_LENGTH = 30;

/** Offered when someone hasn't tagged anything yet, so the first tag is one tap away. */
export const STARTER_TAGS = ['Signed', 'First edition', 'Favorite', 'Book club', 'Lent out', 'Gift', 'Reread'];

/** Trims a typed tag and collapses inner spaces. */
export function normalizeTag(input: string): string {
  return input.trim().replace(/\s+/g, ' ');
}

/** The tag already on the list that matches `input` (ignoring case), if any. */
export function findTag(tags: string[], input: string): string | undefined {
  const key = normalizeTag(input).toLowerCase();
  return tags.find((t) => t.toLowerCase() === key);
}

/**
 * Adds a typed tag to a copy's tags. Returns the new list, or the same list when the
 * tag is blank or already there (ignoring case). Throws when it won't fit: `max` is 10, or the
 * free plan's 3.
 */
export function addTag(tags: string[], input: string, max: number = MAX_TAGS): string[] {
  const tag = normalizeTag(input);
  if (!tag || findTag(tags, tag)) return tags;
  if (tag.length > MAX_TAG_LENGTH) throw new Error(`Tags can be up to ${MAX_TAG_LENGTH} characters.`);
  if (tags.length >= max) {
    throw new Error(max < MAX_TAGS ? `The free plan allows ${max} tags per book.` : `A book can have up to ${max} tags.`);
  }
  return [...tags, tag];
}

/**
 * Tags worth offering while someone adds one: the tags they already use on other books,
 * most used first, then starter ideas. Skips tags this book already has, and when
 * something is typed keeps only tags containing it (those starting with it first).
 */
export function suggestTags(current: string[], library: string[][], query = '', limit = 6): string[] {
  const counts = new Map<string, { tag: string; count: number; order: number }>();
  for (const tags of library) {
    for (const tag of tags) {
      const key = tag.toLowerCase();
      const seen = counts.get(key);
      if (seen) seen.count += 1;
      else counts.set(key, { tag, count: 1, order: counts.size });
    }
  }
  const used = [...counts.values()].sort((a, b) => b.count - a.count || a.order - b.order).map((e) => e.tag);
  const starters = STARTER_TAGS.filter((t) => !counts.has(t.toLowerCase()));

  const taken = new Set(current.map((t) => t.toLowerCase()));
  const q = normalizeTag(query).toLowerCase();
  const pool = [...used, ...starters].filter((t) => !taken.has(t.toLowerCase()));
  if (!q) return pool.slice(0, limit);
  const matches = pool.filter((t) => t.toLowerCase().includes(q) && t.toLowerCase() !== q);
  const starts = matches.filter((t) => t.toLowerCase().startsWith(q));
  return [...starts, ...matches.filter((t) => !starts.includes(t))].slice(0, limit);
}

/** Soft, bookish colour pairs for tag chips. Each pair passes WCAG AA for its text. */
export const TAG_TONES = [
  { background: '#F3E1D7', text: '#7A3E25' }, // rust
  { background: '#E1E9D8', text: '#40562F' }, // sage
  { background: '#DCE5EE', text: '#33506A' }, // slate
  { background: '#ECDEE7', text: '#663856' }, // plum
  { background: '#F2E6C8', text: '#6B4E0E' }, // ochre
  { background: '#D8E9E5', text: '#285C55' }, // teal
] as const;

/** The same tag always gets the same colour, on every book and in every view. */
export function tagTone(tag: string): (typeof TAG_TONES)[number] {
  let hash = 0;
  for (const ch of tag.toLowerCase()) hash = (hash * 31 + ch.charCodeAt(0)) | 0;
  return TAG_TONES[Math.abs(hash) % TAG_TONES.length];
}
