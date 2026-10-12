import { addTag, MAX_TAGS } from '../tags';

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
