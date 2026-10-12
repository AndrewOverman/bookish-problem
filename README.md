# Bookish Problem

Track your book collection on iOS, Android and the web: scan barcodes, find special editions, track reading status, keep a wishlist, and share it all with friends.

See [PLAN.md](PLAN.md) for the stack, data model and roadmap.

## Run it

```bash
npm install
cp .env.example .env   # add your Supabase URL + anon key
npm run web            # browser
npm start              # then open on a phone (development build or Expo Go)
```

Set up the database by running `supabase/migrations/0001_init.sql` in your Supabase project's SQL editor.

## Install on a phone without the app stores

The web build is an installable web app. Host the output of `npm run build:web` (the `dist/` folder) on any HTTPS host (EAS Hosting, Vercel, Netlify), with unknown paths falling back to `index.html`. Then:

- **iPhone:** open the site in Safari, tap Share, then Add to Home Screen.
- **Android:** open the site in Chrome and tap Install when it offers.

It opens full screen with its own icon. The camera only works over HTTPS (or on localhost).

## Checks

```bash
npm run typecheck
npm run build:web
```
