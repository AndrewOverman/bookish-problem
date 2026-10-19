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

## Admin dashboard

`/admin` shows every user with their numbers, book clubs and their members, app-wide statistics, and a filterable log of errors people hit in the app. Admins can also fix someone's username or name, remove their picture, change their email or password, send a reset link, suspend them, make them an admin, or delete the account. It appears as **Admin** in the web sidebar (and in Settings on phones) only for admins.

To set it up:

1. Run `supabase/migrations/0013_admin_dashboard.sql` like the others, then make yourself the first admin in the SQL editor:
   ```sql
   insert into public.app_admins (user_id) select id from auth.users where email = 'you@example.com';
   ```
2. Deploy the Edge Function that changes sign-ins (it needs Supabase's service key, which never goes in the app):
   ```bash
   npx supabase login
   npx supabase functions deploy admin-users --project-ref <your project ref>
   ```
   Everything except the sign-in controls works without it.

The app reports crashes, errors nothing caught, and errors it shows on screen to the `app_errors` table, at most 20 a minute per person. Only admins can read or clear them.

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

## Plus (paid plan)

Plus is a subscription sold through [Lemon Squeezy](https://www.lemonsqueezy.com), which handles payment and sales tax as the merchant of record. The free plan allows 3 tags per book and one club of your own; Plus adds 10 tags, unlimited clubs, the reading charts, Goodreads and StoryGraph import, spine colors and a supporter badge. Anyone can take one 14-day trial without a card. The database enforces the limits (migration `0012_plus_and_accounts.sql`), and until that migration runs the app keeps everything unlocked.

To start selling:

1. Run `supabase/migrations/0012_plus_and_accounts.sql`.
2. In Lemon Squeezy, create a store and one subscription product with three variants: Monthly ($3.99), Yearly ($29) and Founding member ($19/year). Set each variant's confirmation redirect to `https://<your domain>/plus`.
3. Deploy the webhook: `supabase functions deploy lemon-squeezy-webhook --no-verify-jwt`.
4. In Lemon Squeezy, add a webhook to `https://<project>.supabase.co/functions/v1/lemon-squeezy-webhook` with every `subscription_*` event, and copy its signing secret.
5. Set the function's secrets: `supabase secrets set LEMON_SQUEEZY_WEBHOOK_SECRET=... LEMON_SQUEEZY_VARIANT_MONTHLY=... LEMON_SQUEEZY_VARIANT_YEARLY=... LEMON_SQUEEZY_VARIANT_FOUNDING=...`
6. Put each variant's checkout link in the `EXPO_PUBLIC_LEMON_SQUEEZY_CHECKOUT_*` variables.

The webhook writes each subscription to `public.subscriptions`; nobody can write their own row from the app. The founding price is offered while fewer than 200 people have taken it.

Buy buttons on wishlist books link to Bookshop.org or Amazon with your affiliate ids (`EXPO_PUBLIC_BOOKSHOP_AFFILIATE_ID`, `EXPO_PUBLIC_AMAZON_ASSOCIATE_TAG`); people pick the store, or turn them off, in Settings.

The Terms, Privacy and Refund pages live in `src/lib/legal.ts`. They're a plain-language starting point, not legal advice; have them checked before taking payments.

## Checks

```bash
npm test             # unit and screen tests (Jest + React Native Testing Library)
npm run test:db      # database security (Row Level Security) tests
npm run typecheck
npm run lint
npm run build:web
```

`npm test` mocks Supabase and Open Library, so it needs no network or credentials. Tests live next to the code in `__tests__/` folders, and screen tests in `src/__tests__/screens/` (files in `src/app/` are routes).

`npm run test:db` runs `supabase/tests/*_test.sql` against a throwaway local Postgres with every migration applied. It checks who can read and change libraries, wishlists, loans, friendships, profiles, subscriptions and the book catalogue, and never touches your Supabase project. It needs Postgres installed (macOS: `brew install postgresql@16`); set `PG_BIN` if `initdb` isn't on your PATH.
