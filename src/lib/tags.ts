// Limits match the user_books_tags_valid check in migration 0004.
export const MAX_TAGS = 10;
export const MAX_TAG_LENGTH = 30;

/**
 * Adds a typed tag to a copy's tags. Returns the new list, or the same list when the
 * tag is blank or already there (ignoring case). Throws when it won't fit.
 */
export function addTag(tags: string[], input: string): string[] {
  const tag = input.trim().replace(/\s+/g, ' ');
  if (!tag || tags.some((t) => t.toLowerCase() === tag.toLowerCase())) return tags;
  if (tag.length > MAX_TAG_LENGTH) throw new Error(`Tags can be up to ${MAX_TAG_LENGTH} characters.`);
  if (tags.length >= MAX_TAGS) throw new Error(`A book can have up to ${MAX_TAGS} tags.`);
  return [...tags, tag];
}
