import { addTag, MAX_TAGS, suggestTags, TAG_TONES, tagTone } from '../tags';

describe('addTag', () => {
  it('adds a trimmed tag with inner spaces collapsed', () => {
    expect(addTag(['signed'], '  book   club ')).toEqual(['signed', 'book club']);
  });

  it('ignores blanks and duplicates in any case', () => {
    const tags = ['Signed'];
    expect(addTag(tags, '   ')).toBe(tags);
    expect(addTag(tags, 'signed')).toBe(tags);
  });

  it('refuses tags that are too long or too many', () => {
    expect(() => addTag([], 'x'.repeat(31))).toThrow('up to 30 characters');
    const full = Array.from({ length: MAX_TAGS }, (_, i) => `t${i}`);
    expect(() => addTag(full, 'one more')).toThrow('up to 10 tags');
  });
});

describe('suggestTags', () => {
  const library = [['signed', 'Book club'], ['book club'], ['Book Club', 'gift'], ['signed']];

  it('offers the collector’s own tags, most used first, then starter ideas', () => {
    expect(suggestTags([], library, '', 4)).toEqual(['Book club', 'signed', 'gift', 'First edition']);
  });

  it('skips tags the book already has', () => {
    expect(suggestTags(['BOOK CLUB'], library, '', 2)).toEqual(['signed', 'gift']);
  });

  it('filters by what is typed, with tags that start with it first', () => {
    expect(suggestTags([], [['reread'], ['read aloud']], 're')).toEqual(['reread', 'read aloud']);
    expect(suggestTags([], library, 'zzz')).toEqual([]);
  });

  it('leaves out an exact match, since return already adds it', () => {
    expect(suggestTags([], library, 'gift')).toEqual([]);
  });
});

describe('tagTone', () => {
  it('gives a tag the same colour whatever its case', () => {
    expect(tagTone('Signed')).toBe(tagTone('signed'));
    expect(TAG_TONES).toContain(tagTone('anything'));
  });
});
