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
4. `supabase/migrations/0004_admin.sql` (Phase 4: admin import function and PDF path check; additive only)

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

## 5. Admin dashboard (Phase 4)
- Open `/admin` while signed in as the owner or an admin. Students and guests see "غير مصرح".
- Content flow: Subjects → Lessons → Question banks → (PDF upload, JSON import, question editor).
- Publish a bank only after it has at least one question or a PDF. Subjects, lessons, and banks are hidden
  from students until each level is published.
- Owner only: **الإداريون** tab to grant or revoke the admin role. Role changes go through `set_user_role`.
- Deleting a subject, lesson, or bank also deletes its questions, and student progress and bookmarks on them.
  The dashboard asks for confirmation first.
- If a storage deletion fails after the database row is removed, the dashboard shows a warning. The orphaned
  file can be deleted in **Storage → question-pdfs** in the Supabase dashboard.

## 6. Hosting
- Set the same two `VITE_` variables in the host's environment settings (Netlify: Site configuration → Environment variables).
- Redeploy after changing environment variables. Content changes do not need a redeploy.
- The SPA fallback (`public/_redirects`) lets `/subjects/...` and `/admin/...` load `index.html` on refresh.

## Security notes
- Guests can read published content only. Guest progress stays in the browser.
- Students can read their own progress, bookmarks, and attempts only.
- Staff (owner and admins) manage content. Only the owner manages roles.
- Admins cannot change roles; the owner cannot change their own role or create a second owner.
- Uploads and PDFs are private. Students get short-lived signed URLs only for published banks.
- Known limitation: correct answers are readable with the question row. Before exams are enforced,
  move `correct_index` and `explanation` into a staff-only table.
