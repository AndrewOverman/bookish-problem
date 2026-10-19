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

Set up the database by running each file in `supabase/migrations/` in order (`0001_init.sql`, `0002_shelf_display.sql`, `0003_security_hardening.sql`, `0004_list_view_and_tags.sql`, ...) in your Supabase project's SQL editor.

## Hosting

The web build is an installable web app hosted on Netlify (`netlify.toml` has the build command, the fallback to `index.html` and cache headers). To set it up:

1. On netlify.com, add a new site from the GitHub repository. Netlify reads `netlify.toml`, so there's nothing to fill in.
2. Under Site configuration > Environment variables, add every `EXPO_PUBLIC_*` value from `.env.example`. Expo bakes them in at build time, so redeploy after changing one.
3. Rename the site (for example to `bookish-problem.netlify.app`) or add your own domain under Domain management. Either way Netlify serves it over HTTPS, which the camera needs.
4. In Supabase, set Authentication > URL Configuration > Site URL to the site's address and add `https://<site address>/**` to Redirect URLs.

Any HTTPS host that falls back to `index.html` for unknown paths works too.

## Install on a phone without the app stores

Once the site is hosted, nobody needs Expo Go:

- **iPhone:** open the site in Safari, tap Share, then Add to Home Screen.
- **Android:** open the site in Chrome and tap Install when it offers.

It opens full screen with its own icon. The camera only works over HTTPS (or on localhost).

So the sign-up confirmation email opens the app, add these under Authentication > URL Configuration > Redirect URLs in Supabase:

- `bookishproblem://**` (development and store builds)
- `exp://**` (Expo Go)
- `http://localhost:8081/**` (web while developing), plus your deployed web URL followed by `/**`

## Checks

```bash
npm test             # unit and screen tests (Jest + React Native Testing Library)
npm run test:db      # database security (Row Level Security) tests
npm run typecheck
npm run lint
npm run build:web
```

`npm test` mocks Supabase and the book APIs, so it needs no network or credentials. Tests live next to the code in `__tests__/` folders, and screen tests in `src/__tests__/screens/` (files in `src/app/` are routes).

`npm run test:db` runs `supabase/tests/*_test.sql` against a throwaway local Postgres with every migration applied. It checks who can read and change libraries, wishlists, loans, friendships, profiles and the book catalogue, and never touches your Supabase project. It needs Postgres installed (macOS: `brew install postgresql@16`); set `PG_BIN` if `initdb` isn't on your PATH.
