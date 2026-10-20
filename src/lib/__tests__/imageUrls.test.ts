import { catalogCoverUrl, displayAvatarUrl, displayCoverUrl } from '../imageUrls';

jest.mock('../supabase', () => ({ supabaseUrl: 'https://abc.supabase.co' }));

describe('catalogCoverUrl', () => {
  it('keeps Open Library covers', () => {
    const url = 'https://covers.openlibrary.org/b/id/12345-L.jpg?default=false';
    expect(catalogCoverUrl(url)).toBe(url);
  });

  it.each([
    'https://tracker.example.com/pixel.gif',
    'http://covers.openlibrary.org/b/id/1-L.jpg',
    'https://covers.openlibrary.org.evil.example/a.jpg',
    'https://covers.openlibrary.org:8443/b/id/1-L.jpg',
    'https://books.google.com/books/content?id=abc',
    `https://covers.openlibrary.org/${'x'.repeat(300)}`,
    'javascript:alert(1)',
    null,
  ])('refuses %p', (url) => {
    expect(catalogCoverUrl(url)).toBeNull();
  });
});

describe('displayCoverUrl', () => {
  it('shows Open Library covers and older Google Books ones', () => {
    expect(displayCoverUrl('https://covers.openlibrary.org/b/id/1-M.jpg')).toBeDefined();
    expect(displayCoverUrl('https://books.google.com/books/content?id=abc')).toBeDefined();
  });

  it("doesn't load pictures from anywhere else", () => {
    expect(displayCoverUrl('https://tracker.example.com/pixel.gif')).toBeUndefined();
    expect(displayCoverUrl(null)).toBeUndefined();
  });
});

describe('displayAvatarUrl', () => {
  it("shows pictures in this project's avatars bucket", () => {
    const url = 'https://abc.supabase.co/storage/v1/object/public/avatars/u1/avatar-1.jpg';
    expect(displayAvatarUrl(url)).toBe(url);
  });

  it.each([
    'https://tracker.example.com/me.jpg',
    'https://evil.supabase.co/storage/v1/object/public/avatars/u1/avatar-1.jpg',
    'https://abc.supabase.co/storage/v1/object/public/other/u1/a.jpg',
    'https://abc.supabase.co/storage/v1/object/public/avatars/../../other/a.jpg',
  ])('refuses %p', (url) => {
    expect(displayAvatarUrl(url)).toBeUndefined();
  });

  it('shows nothing before Supabase is set up', () => {
    expect(displayAvatarUrl('https://abc.supabase.co/storage/v1/object/public/avatars/u1/a.jpg', '')).toBeUndefined();
  });
});
