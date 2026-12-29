# weekly

A minimal macro tracker: define your own food items (protein/carb/fat), log them by clicking a
searchbar entry, and see this week's running totals plus an average-daily figure — no per-day
breakdown, only the week view. Weeks start Monday. The current week's daily average divides by
the fraction of the week that has actually elapsed (hours so far / 24); completed weeks divide by
7.

**Works with no account.** Items and logs are kept in the browser's `localStorage` until you sign
in. Signing in (email magic link, no password) switches the app to Supabase-backed storage so your
items and history follow you across devices — the first time you sign in, whatever you'd already
tracked locally is uploaded to your new account automatically (see `lib/store/migrate.ts`).

Stack: Next.js (App Router) + Supabase (email magic-link auth, Postgres with Row Level Security) +
Tailwind/shadcn. No custom backend — the browser talks to Supabase directly when signed in,
protected by RLS; there is no server-side auth gate, since the app is fully usable signed out.

## 1. Local development, no account needed

```bash
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) — you can create items and log them right
away, no Supabase project required. Data lives in `localStorage` until you sign in.

## 2. Create a Supabase project (only needed for sign-in/sync)

1. Create a project at [supabase.com](https://supabase.com).
2. Open the SQL editor and run [`supabase/migrations/0001_init.sql`](supabase/migrations/0001_init.sql),
   then [`supabase/migrations/0002_goals.sql`](supabase/migrations/0002_goals.sql),
   [`supabase/migrations/0003_log_amounts.sql`](supabase/migrations/0003_log_amounts.sql),
   [`supabase/migrations/0004_week_notes.sql`](supabase/migrations/0004_week_notes.sql),
   [`supabase/migrations/0005_movements.sql`](supabase/migrations/0005_movements.sql),
   [`supabase/migrations/0006_item_staples.sql`](supabase/migrations/0006_item_staples.sql),
   [`supabase/migrations/0007_raw_macros.sql`](supabase/migrations/0007_raw_macros.sql),
   [`supabase/migrations/0008_lifts.sql`](supabase/migrations/0008_lifts.sql),
   [`supabase/migrations/0009_habits.sql`](supabase/migrations/0009_habits.sql),
   [`supabase/migrations/0010_events.sql`](supabase/migrations/0010_events.sql) and
   [`supabase/migrations/0011_protein_min.sql`](supabase/migrations/0011_protein_min.sql).
   These create the `items`/`logs`/`raw_macros`/`goals`/`week_notes`/`movements`/`movement_logs`/
   `lifts`/`lift_sets`/`habits`/`habit_checks`/`events` tables and their Row Level Security policies.
3. Under **Authentication → Sign In / Providers**, confirm Email is enabled (it is by default; no
   password is required — this app uses magic links).
4. Under **Authentication → URL Configuration**, set:
   - **Site URL**: your Render URL once deployed (e.g. `https://weekly.onrender.com`), or
     `http://localhost:3000` for local dev.
   - **Redirect URLs**: add both `http://localhost:3000/auth/callback` and
     `https://<your-render-app>.onrender.com/auth/callback`.
5. Under **Project Settings → API**, copy the **Project URL** and **anon public** key.
6. `cp .env.local.example .env.local` and fill in the two values from step 5, then restart `npm run dev`.

## 3. Deploy to Render

1. Push this repo to GitHub.
2. In Render, choose **New → Blueprint** and point it at the repo (it will pick up
   [`render.yaml`](render.yaml)), or create a Web Service manually with:
   - Build command: `npm ci && npm run build`
   - Start command: `npm start`
3. Set the two environment variables on the service: `NEXT_PUBLIC_SUPABASE_URL` and
   `NEXT_PUBLIC_SUPABASE_ANON_KEY` (same values as your `.env.local`). The app works even if these
   are left unset — sign-in just won't function until they're set and a Supabase project exists.
4. Once deployed, add `https://<your-app>.onrender.com/auth/callback` to Supabase's redirect URLs
   and update the Site URL (step 2.4) if you haven't already.

The anon key is safe to expose to the browser — Row Level Security on `items`/`logs` is what
actually restricts each signed-in user to their own rows.

## Notes

- Data model is an event log (`logs`, one row per click) rather than counters, so weekly totals
  are just a filter/sum over the full log list and any past week can be recomputed on demand.
- Additional raw macros (`raw_macros`) add to a week without an item, for exceptions and rare
  foods. Each entry counts toward its week's totals, goals, History and exports just like a log.
- Lifts (`lift_sets`, one row per set) are logged with a weight and reps per set. A lift's goals
  repeat over the Calendar's 4-week blocks: each lift can have a goal for each week of the cycle
  (week 1, 2, 3 or 4), and only the current week's goal is active. A week's goal is a list of
  lines like "3 sets of 105 kg for 4 reps"; a set counts toward a line when it has at least that
  weight and at least those reps, each set counts once, and harder lines fill first
  (`goalProgress` in `lib/lifts.ts`). Sets are listed hardest first, by estimated one-rep max.
- Supabase answers a single select with at most 1000 rows ("Max rows" in the API settings) and
  doesn't say when it stopped there. Every list in `lib/store/remote.ts` is therefore read
  through `selectAll` (`lib/supabase/selectAll.ts`), which fetches page by page until nothing is
  left. Any new list read must use it too, ordered by something unique.
- Local mode (`lib/store/local.ts`) and Supabase mode (`lib/store/remote.ts`) implement the same
  `DataStore` interface (`lib/store/types.ts`), so the UI components don't know or care which one
  is active — `lib/store/AuthProvider.tsx` picks based on sign-in state.
- Editing/deleting items, undoing a log entry, and per-day breakdowns are intentionally not
  built — the app only ever shows week-level numbers. Habits are the one exception: they're
  checked off per day (`habit_checks`, one row per habit per day done, keyed by the local
  calendar date) against an optional goal of days per week.
- A habit can include other habits (`habits.includes`). Checking it on a day also checks every
  habit it includes, directly or through others, that isn't checked yet; those checks are stored
  with `auto = true`. Unchecking it removes its check and every `auto` check left without a
  checked habit that directly includes it, so a check you made yourself is never removed by
  unchecking another habit (`toggleHabit` in `lib/habits.ts`).
- The Calendar section doesn't use months. Its year starts on the first Monday of January and is
  split into 13 blocks of exactly 4 weeks (52 weeks). The next year starts on its own first
  Monday, usually the day after week 52; in some years (e.g. 2029) that's a week later, and the
  week in between is shown as the year's leftover week (`lib/calendar.ts`). Appointments
  (`events`) are kept per local calendar day, with an optional start and end time.
- Protein has two goals: the full goal and a minimum ("Protein min"). The All goals bar counts the
  share of the minimum reached, or of the full goal when no minimum is set. All movements pools the
  reps of every move with a goal, each counting only up to its own goal (positions are pooled
  separately, in time held); All lifts counts only sets that fill a goal line (`goalProgress`).
- The All goals bar weighs Protein, Movement and Lifts by factors set under it ("Weights"), kept
  per device in `localStorage`. Weights are relative and categories without goals are left out.
- Render's free plan sleeps after 15 idle minutes. `proxy.ts` makes the server request its own
  `/api/keepalive` once, about 14½ minutes after the last visit, so it sleeps about 30 minutes after
  the last visit instead.
