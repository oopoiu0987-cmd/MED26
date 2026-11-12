# MED26 — Supabase setup

Everything here uses free tiers. No secret keys belong in this repository.

## 1. Local environment
1. Copy `.env.example` to `.env.local`.
2. Set `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` (publishable key only).
3. `npm install && npm run dev`.

## 2. Database migrations (manual)
Open **Supabase Dashboard → SQL Editor → New query** and run, in order:
1. `supabase/migrations/0001_schema.sql`
2. `supabase/migrations/0002_rls.sql`
3. `supabase/migrations/0003_storage.sql`

Each file runs in one transaction-safe batch. Re-running a file fails on existing objects, so run each once.

## 3. Google OAuth
1. **Google Cloud Console** → APIs & Services → Credentials → *Create OAuth client ID* → type **Web application**.
2. Under *Authorized redirect URIs* add:
   `https://obdftuxqpncnwyprhunb.supabase.co/auth/v1/callback`
3. Copy the Client ID and Client Secret.
4. **Supabase Dashboard → Authentication → Providers → Google**: enable it and paste both values.
5. **Authentication → URL Configuration**:
   - *Site URL*: your permanent production URL.
   - *Redirect URLs*: add `http://localhost:5173/**` and your production URL with `/**`.

## 4. Make the owner
1. Sign in once with the owner's Google account so a profile row exists.
2. In the SQL Editor run (replace the email):
   ```sql
   update public.profiles set role = 'owner' where email = 'owner@example.com';
   ```
   This is the only way to create the owner. The unique index allows one owner.
3. Admins are then added by the owner with:
   ```sql
   select public.set_user_role('<user-uuid>', 'admin');
   ```
   Run this while signed in as the owner (`auth.uid()` must be the owner), e.g. from the app in a later phase.

## 5. Hosting
- Set the same two `VITE_` variables in the host's environment settings.
- Configure a single-page-app fallback so `/subjects/...` loads `index.html` on refresh.

## Security notes
- Guests can read published content only. Guest progress stays in the browser.
- Students can read their own progress, bookmarks, and attempts only.
- Staff (owner and admins) manage content. Only the owner manages roles.
- Known limitation: correct answers are readable with the question row. Before exams are enforced,
  move `correct_index` and `explanation` into a staff-only table.
