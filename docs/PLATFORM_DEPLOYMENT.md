# MED26 coordinated upgrade — iPad deployment guide

This is a reviewable source update based on **PR #3 commit `230c27d`**. It has not been merged, pushed, published, deployed, or applied to production. No billing was enabled. Keep PR #3 open and preserve its working changes.

## Files

- [The only new SQL migration: 0009_platform_upgrade.sql](../supabase/migrations/0009_platform_upgrade.sql)
- [Complete standalone ai-import Edge Function](deployment/ai-import.ts), preserved byte for byte from PR #3. No new Edge Function is needed for the platform features.
- [Release report, tests, limits, and checklist](PLATFORM_RELEASE.md)
- Existing [0007](../supabase/migrations/0007_ai_import.sql) and [0008](../supabase/migrations/0008_ai_import_recovery.sql) remain unchanged. **Never rerun applied migrations.**

## PR #4 preview isolation and repairs

For this PR's preview, follow [PR4_PREVIEW_TESTING.md](PR4_PREVIEW_TESTING.md) first. Deploy previews now require dedicated staging settings and refuse production fallback. It covers the exact staging Auth callback, migration checks, and staging-only AI CORS. These settings do not authorize changing production.

## Minimum manual steps

1. **Review and back up.** In Safari, open the source update and Supabase Dashboard in Split View. Select the existing MED26 project; check its project reference carefully. Obtain your normal database backup/export before release. Prefer a free staging project for the first application of this migration. Do not paste tokens or secrets into chat, GitHub, or screenshots.
2. **Check the migration history.** Confirm which of 0001–0008 are already installed. An existing Phase 7 installation needs **only 0009**, once. If PR #3 was never installed, apply only the missing migrations in order, then 0009; do not run a combined reset script. The new script is transactional and preserves existing users, roles, questions, answers, progress, bookmarks, and attempts. It creates new tables, policies, and API functions; it does not fabricate past learning events.
3. **Apply 0009 once.** In Supabase **SQL Editor → New query**, paste the complete Raw contents of `0009_platform_upgrade.sql` and tap **Run**. Do not include Markdown fences or line numbers. Confirm success before releasing the frontend. On an error, stop and retain the error for investigation; do not delete existing objects, loosen policies, or rerun older migrations. Schema reload notification is included.
4. **Confirm private storage.** In Storage, confirm `question-images` is **private**, capped at 8 MiB, and allows only JPEG, PNG, and WebP. Keep `question-pdfs` and `ai-import-pdfs` private with their existing rules. Do not enable public URLs. New images are uploaded through the app after manual verification; there is no automatic PDF-image extraction or production backfill.
5. **Release the reviewed frontend through your normal hosting process.** Use this complete source, including PR #3, install with `npm ci`, and run `npm run build`. Publish the resulting `dist` only when you deliberately approve the release. Keep the existing public `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY`; there are no new frontend secrets or paid services. Keep SPA routing (`public/_redirects`) and the existing hostname. The development toolchain now uses Vite 6, React Router 7's existing declarative APIs, and patched PostCSS; use a supported Node 22/24 build environment.
6. **Perform the live acceptance checklist below before opening the update to all students.** Create a small, clearly labeled unpublished test bank and a test flashcard deck through the app. Publish only the content you choose to expose, under a published subject and lecture. Never run `supabase/tests` fixtures against production.

If only the SQL has been applied, the old frontend can still use the preserved API functions. Finish the coordinated frontend release promptly. Ordinary question deletion in the new UI archives questions; the old frontend's deletion path remains destructive until replaced. Roll back frontend source through the normal hosting process if necessary; do not drop the additive tables or reverse production migrations automatically.

## Existing AI importer: only if PR #3's function is not already installed

There is **no importer source change** in this upgrade. An installation already running PR #3 needs no Edge Function redeployment. Keep AI Smart Import experimental until a real hosted PDF passes human review.

If it has never been installed, after applying only missing 0007/0008 migrations:

1. Open the complete [standalone source](deployment/ai-import.ts) using Raw view. In Supabase **Edge Functions**, open/create **`ai-import`**, replace `index.ts` with the whole file, and deliberately deploy it when ready.
2. Set platform **Verify JWT** to **off**, matching `supabase/config.toml`. The handler still requires and verifies the user's bearer JWT through Supabase Auth and checks the current database staff role on every request. Do not remove those checks. Existing 0008 installations updating an older worker should pause processing and let its 100-second leases expire before applying/deploying the matched 0008 source.
3. Confirm the secret **name** `GEMINI_API_KEY` exists server-side. Supabase supplies its own service credentials. Do not copy secret values anywhere, add Gemini keys to Vite/Netlify, change model quotas, enable billing, or add fallback providers. The preserved model is `gemini-3.6-flash`.
4. Keep the exact existing CORS origins: `https://poetic-daffodil-d1058f.netlify.app` and `https://deploy-preview-3--poetic-daffodil-d1058f.netlify.app`. A different preview hostname is intentionally denied by production. A separately identified staging function can explicitly permit PR #4 as described in the preview guide. Do not use `*`, permit missing/null origins, or weaken role enforcement to make a preview work.

## Investigating a 403 safely

The code and local handler tests distinguish these cases; the original live 403 has **not** been reproduced with hosted telemetry.

| Observation | Meaning and next check |
| --- | --- |
| `origin_forbidden`, 403 | Compare the browser Network request's Origin exactly with the two allowed hosts. Missing/null origins are denied, including Dashboard Test calls without an Origin header. The preview separator is two ASCII hyphens. |
| Allowed preflight | OPTIONS returns 204 with that exact allowed origin. No user token is required for preflight. |
| Allowed origin, no/invalid user JWT | Expected 401. An anon API key is not a signed-in staff JWT. Reauthenticate in the app; do not paste session tokens into diagnostics. |
| `forbidden`, 403 | The current verified account lacks owner/admin permission, the role lookup failed, or it is an anonymous account. Check the existing owner's Team page and database profile; do not grant client writes to `profiles.role`. |
| Storage/PostgREST permission denied | Draft, archived, unpublished-parent content, foreign personal records, and explanation assets during active exams are deliberately restricted. Check publication state and identity before changing policy. |
| Gateway rejects a valid asymmetric JWT before handler | Check the existing function's platform Verify JWT setting against `config.toml`; retain handler authentication and database authorization. |

Share only sanitized status/error codes, hostnames, request times, and safe job diagnostics. Do not share authorization headers, keys, raw provider messages, PDF content, or student data. Gemini outages must leave Study, JSON import, manual editing, review, and flashcards usable.

## Live acceptance before release

- [ ] Existing owner signs in with Google; existing admin and student accounts retain the correct roles and progress. Guest browsing still works. Sign out and switch accounts; the previous user's learning UI clears.
- [ ] Student/guest cannot open administration, read the student directory, write roles/scores, access drafts, or read another student's progress/reports/review schedules. Owner can grant/revoke admin; admins cannot manage roles.
- [ ] Upload a non-sensitive question image and an explanation image. Preview, zoom, crop from an original PDF, replace, and remove. Verify both images manually. Check unpublished subject/lecture/bank denial and archived-question denial with a second account. Short signed image URLs expire in 60 seconds; do not treat a previously issued URL as immediately revocable.
- [ ] Study, bank Review, global Review, Deep Dive, and exam results display the relevant images and academic sections without changing original English stems/options or existing explanations.
- [ ] Dashboard matches a small manually counted set of saved answers; reopening feedback does not add attempts. Weekly events start at this migration; earlier unsaved attempt history is unavailable.
- [ ] Bookmark and mark a question difficult; review it incorrectly/correctly; verify the due queue and persistent spacing. Create/publish a flashcard deck under a course/lecture; flip and grade a card; reload and check its due date.
- [ ] Start timed and untimed exams across several lectures. Confirm random ordering persists on resume, answers and flags save, the grid works, submission requires confirmation, results include lecture performance, and active-exam questions cannot reveal answers through other endpoints.
- [ ] Submit a student error report, process it as admin, save the resolution, and confirm another student cannot read it. Check the content audit log and archive/restore/bulk confirmation.
- [ ] Check original JSON import and experimental AI human-approval workflows in an unpublished bank. Verify provider failure does not block manual management or study. Use only approved free quota for a deliberate live AI test.
- [ ] Test iPhone, **physical iPad Safari**, and desktop in light/dark mode, keyboard focus, image scrolling/zoom, PDF rendering, Google redirect, and the actual production host's CORS behavior.

These live checks are manual release gates, not actions already performed by this task.
