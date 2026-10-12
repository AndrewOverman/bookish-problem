# Book Collector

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

So the sign-up confirmation email opens the app, add these under Authentication > URL Configuration > Redirect URLs in Supabase:

- `bookishproblem://**` (development and store builds)
- `exp://**` (Expo Go)
- `http://localhost:8081/**` (web while developing), plus your deployed web URL followed by `/**`

## Checks

```bash
npm run typecheck
npm run build:web
```
