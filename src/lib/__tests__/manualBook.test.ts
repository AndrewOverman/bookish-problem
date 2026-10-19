import { EMPTY_MANUAL_FORM, manualEdition } from '../manualBook';

jest.mock('../supabase', () => ({ supabase: {}, isSupabaseConfigured: true }));

const form = (fields: Partial<typeof EMPTY_MANUAL_FORM>) => ({ ...EMPTY_MANUAL_FORM, ...fields });

describe('manualEdition', () => {
  it('builds an edition from the form', () => {
    const result = manualEdition(
      form({ title: ' My Zine ', authors: 'Ann Lee, Bo Kim,', format: 'Paperback', year: '2024', pages: '48', isbn: '978-0-14-143951-8' }),
      2026,
    );
    expect(result).toMatchObject({
      edition: {
        title: 'My Zine',
        authors: ['Ann Lee', 'Bo Kim'],
        format: 'Paperback',
        page_count: 48,
        isbn13: '9780141439518',
        isbn10: '0141439513',
        cover_url: null,
      },
    });
  });

  it('allows a book with only a title', () => {
    expect(manualEdition(form({ title: 'Family recipes' }), 2026)).toMatchObject({ edition: { title: 'Family recipes', isbn13: null } });
  });

  it('says what to fix', () => {
    expect(manualEdition(form({}), 2026)).toEqual({ error: 'Add the book’s title.' });
    expect(manualEdition(form({ title: 'x', isbn: '12345' }), 2026)).toHaveProperty('error', expect.stringContaining('ISBN'));
    expect(manualEdition(form({ title: 'x', year: '99' }), 2026)).toHaveProperty('error', expect.stringContaining('year'));
    expect(manualEdition(form({ title: 'x', year: '2028' }), 2026)).toHaveProperty('error');
    expect(manualEdition(form({ title: 'x', pages: '12.5' }), 2026)).toHaveProperty('error', expect.stringContaining('Pages'));
  });
});
