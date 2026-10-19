# Bookish Problem: Plan

An app for tracking a personal book collection on iOS, Android and the web, from one React Native codebase.

## Decisions (defaults, open to change)

| Area | Choice | Why |
| --- | --- | --- |
| App framework | **Expo (SDK 57) + TypeScript + Expo Router** | One codebase for iOS, Android and web; file-based routing; EAS builds without Xcode/Android Studio. |
| Backend | **Supabase** (Postgres, Auth, Row Level Security) | Accounts, data and the friends system with privacy enforced in the database, no server to run. A Laravel API would also work if you'd rather reuse that stack. |
| Book data | **Open Library**, plus books people type in themselves | Free and openly licensed. Open Library groups every edition of a work, which is what makes finding special editions possible. Google Books was a fallback until Plus: its terms don't allow charging for an app that uses it. |
| Barcode scanning | **expo-camera** `CameraView` with EAN-13 / UPC-A | Built into Expo; book barcodes are EAN-13 ISBNs. Manual ISBN entry as a fallback (and for web without a camera). |

## Features

1. **Barcode scanning**: point the camera at the back cover, the ISBN is looked up, and the exact edition is shown with "Add to library" / "Add to wishlist".
2. **Search & special editions**: search by title, author or ISBN. Each result is a *work*; opening it lists all known *editions* (publisher, year, format, edition name such as "Collector's Edition", ISBN, cover) so you can pick the exact one you own.
3. **Reading status**: each book in your library has a status of *Want to read*, *Reading*, *Read* or *Did not finish*, plus optional rating, start/finish dates and notes.
4. **Wishlist**: books you want but don't own. Moving a wishlist book to your library is one tap.
5. **Friends**: find people by username, send/accept friend requests. Friends can view each other's library, wishlist and reading statuses (read-only).

## Data model (Supabase / Postgres)

See `supabase/migrations/0001_init.sql`.

- `profiles`: one per user (`username`, `display_name`, `avatar_url`). Readable by any signed-in user so friends can be found.
- `books`: a shared catalogue of *editions*, keyed by ISBN-13 where available, with `work_key` (Open Library work id) linking editions of the same book, plus `edition_name`, `format`, `publisher`, `published_date`, `cover_url`.
- `user_books`: a user's copy of an edition. `shelf` is `library` or `wishlist`; `reading_status`, `rating`, `started_at`, `finished_at`, `notes`. Unique per (user, book).
- `friendships`: `requester_id`, `addressee_id`, `status` (`pending` | `accepted`).

**Privacy is enforced with Row Level Security**: a `user_books` row is readable only by its owner or by an accepted friend (`are_friends()` function), and writable only by its owner.

## App structure

```
src/
  app/                    Expo Router screens
    _layout.tsx           root stack + auth provider
    sign-in.tsx           email/password sign in & sign up
    (tabs)/
      index.tsx           My Library (filter by reading status)
      search.tsx          Search Open Library
      scan.tsx            Barcode scanner + manual ISBN entry
      wishlist.tsx        Wishlist
      friends.tsx         Friends, requests, find by username
    work/[key].tsx        Editions of a work (special editions)
    book/[isbn].tsx       One edition: add to library/wishlist, set status
    friend/[id].tsx       A friend's library, wishlist and statuses
  lib/
    supabase.ts           client (AsyncStorage session on native, localStorage on web)
    auth.tsx              session context
    bookApi.ts            Open Library lookups
    collection.ts         library / wishlist / status queries
    friends.ts            friend requests and friend data
supabase/migrations/      database schema + RLS policies
```

## Milestones

1. **Foundation** (this scaffold): Expo app with tabs, Supabase schema, book lookup, scan, search, editions, library, wishlist, friends screens wired end to end.
2. **Polish the core loop**: cover images everywhere, pull-to-refresh, empty states, optimistic updates, duplicate-copy handling (owning two editions of the same work).
3. **Social**: friend activity feed ("Sam finished *Dune*"), see which friends own/want a book on its detail page, wishlist sharing link for gifts.
4. **Collector extras**: custom tags (signed, first edition, slipcase), condition, purchase price, location/shelf, stats (books read per year), CSV import from Goodreads.
5. **Ship**: EAS builds for iOS/Android, web deploy (EAS Hosting or Vercel), app icons, store listings.

## Getting started

1. `npm install`
2. Create a Supabase project, run `supabase/migrations/0001_init.sql` in its SQL editor.
3. Copy `.env.example` to `.env` and fill in `EXPO_PUBLIC_SUPABASE_URL` and `EXPO_PUBLIC_SUPABASE_ANON_KEY`.
4. `npm run web` for the browser, or `npm start` and open in a development build on a phone.

Scanning needs a development build (`npx expo run:ios` / `run:android` or `eas build --profile development`) or Expo Go; search and editions work without an account. Library, wishlist and friends need Supabase configured.

## Open questions for Andrew

- Supabase OK, or would you rather back this with Laravel like your other app?
- Should friends see *everything*, or should each user be able to mark items/lists private?
- Where should the code live? (A new GitHub repo, `AndrewOverman/bookish-problem`, when you're ready.)
