# PR #4 — isolated preview deployment and test status

This repair is limited to preview routing/authentication, attachment diagnostics, staging isolation, and staging-only AI import CORS. It adds no unrelated product features. Production settings/data/functions have not been changed. PR #3 and migrations 0001–0009 are retained.

## Findings and fixes

- Admin links in the source are relative React Router links; no hardcoded production admin URL was found. The old login flow always returned to `/subjects` and discarded the guard's intended admin path. The new preview flow preserves a validated local return path in origin-scoped session storage and uses PKCE with a stable, exact `/auth/callback` URL on the preview origin. The callback rejects external/protocol-relative/backslash return paths. Production keeps its existing `/subjects` return URL and implicit-flow behavior.
- Supabase can fall back to its configured Site URL when a requested callback is not allowlisted. If staging Auth uses the production Site URL or lacks the preview callback, frontend relative links alone cannot repair that hosted setting. This remains a management-console verification requirement, not a confirmed live root cause.
- The previous preview inherited the same generic `VITE_SUPABASE_*` variables as production, with no staging-only guard. It now refuses to initialize Supabase in a deploy preview unless dedicated staging settings exist and identify a different project. Missing/mismatched settings display a setup error and cause no backend requests. This deliberately blocks testing instead of risking production writes.
- A missing `question_media` table or column (0009 absent/PostgREST schema stale) previously produced only a generic attachments error. Missing-schema errors now identify the 0009 prerequisite safely and retain a working retry. Permission failures stay permission failures; there is no empty-array/public-bucket fallback and no RLS relaxation. This failure was reproduced with an isolated fixture; the live backend's actual schema remains unverified.
- Production AI import keeps its fixed existing origin list. A separate staging deployment can accept only explicitly named HTTPS Deploy Preview origins after validating a distinct staging project reference. Missing/invalid staging configuration fails closed. JWT verification through Supabase Auth and current database role checks remain mandatory. Model, provider limits, recovery, human approval, and quotas are unchanged.

## Configure only the isolated staging project

1. Identify the production and staging project references in Supabase management. They must be distinct projects/branches with separate databases, Auth users, Storage, and function secrets. A preview URL or a new database schema inside production is **not** isolation. Do not copy production student data, sessions, service-role keys, or storage files into staging.
2. In Netlify's **deploy-preview context only**, configure the public build settings:

   | Variable | Value |
   | --- | --- |
   | `VITE_STAGING_SUPABASE_URL` | `https://<verified-staging-ref>.supabase.co` |
   | `VITE_STAGING_SUPABASE_PUBLISHABLE_KEY` | That staging project's publishable/anon key; never a service-role key |
   | `VITE_PRODUCTION_SUPABASE_URL` | Production's public URL, used solely to reject equality |

   Keep production's existing `VITE_SUPABASE_URL`/publishable key unchanged. The preview ignores those generic variables. Netlify's `CONTEXT=deploy-preview` is embedded by Vite; the stable preview hostname is checked too. Do not manually override context to bypass the isolation guard. Rebuild the PR preview after setting the variables. This source change does not create hosted environment variables.
3. In **staging Auth → URL Configuration**, set Site URL to `https://deploy-preview-4--poetic-daffodil-d1058f.netlify.app`. Allow the exact redirect URL `https://deploy-preview-4--poetic-daffodil-d1058f.netlify.app/auth/callback`. No wildcard domain or production redirect is necessary. The callback URL has no `next` query parameter; the safe return path stays in the same browser tab's session storage. Keep production Auth URL configuration untouched.
4. Configure Google sign-in on staging with a staging OAuth client. Its provider callback is `https://<staging-ref>.supabase.co/auth/v1/callback`; keep its credentials server-side in staging Auth. Do not change the production OAuth client. Real Google redirect verification requires an authorized staging test account and the actual allowlist; mocked tests cannot establish that it is configured.
5. Verify the staging migration history. Apply only missing migrations in order; an installation already through 0008 needs **0009 once**. Do not rerun earlier migrations. No schema application was performed by this repair. Run the read-only [0009 readiness check](../supabase/verification/0009_readiness.sql) in staging: tables/RLS/RPCs/private buckets must exist and both answer-column privileges must be false. Recheck the selected project reference before executing any later fixture writes. A schema-cache refresh after a confirmed migration is an administrator action on staging only; do not conceal a missing table by loosening policy.
6. Create only synthetic/non-sensitive staging test content and dedicated test roles. Create or assign the staging owner deliberately through the staging owner's normal administration process. Never grant an admin role based on client metadata. Do not reuse/copy production student accounts or tokens.

## Staging-only AI function configuration

Deploy the regenerated [complete standalone function](deployment/ai-import.ts) as `ai-import` **on staging only**. Keep Supabase's platform Verify JWT toggle consistent with the existing function design (`verify_jwt=false`); application JWT verification and database authorization remain in the handler. Do not change the production deployment or its toggle.

In staging Edge Function settings, supply:

```text
AI_IMPORT_DEPLOYMENT_MODE=staging
AI_IMPORT_STAGING_PROJECT_REF=<verified-staging-ref>
AI_IMPORT_PRODUCTION_PROJECT_REF=<verified-production-ref>
AI_IMPORT_ALLOWED_PREVIEW_ORIGINS=https://deploy-preview-4--poetic-daffodil-d1058f.netlify.app
```

Supabase supplies the staging `SUPABASE_URL` and service-role secret. A staging `GEMINI_API_KEY`, if available under the existing free allowance, belongs only in staging function secrets. Never send keys/tokens in chat or expose them through `VITE_` variables. No provider call should be attempted until the correct project and free/no-billing configuration are confirmed. No billing, paid plan, provider switch, or quota increase is required or authorized.

Only explicitly listed exact preview origins are accepted. A production origin, missing/null origin, wildcard, arbitrary Netlify host, HTTP localhost, spoofed suffix, or equal staging/production project reference is denied. Production mode ignores the preview-origin setting and preserves its previous two origins. A production user JWT is invalid on staging; a signed-in staging student is still forbidden. Allowed OPTIONS returns 204, missing/foreign JWT 401, current non-staff role 403, and a verified staging owner/admin may process their own staging jobs. CORS is an additional browser restriction, not a substitute for authentication.

## Isolated validation

- `npm test`: 35 tests, including preview isolation, unchanged production selection/CORS, safe callbacks, missing-schema diagnostics, and exact staging CORS identity/origin checks.
- `npm run test:sql`: all nine migrations, the read-only readiness checks, and the four original/current regression suites in disposable PostgreSQL. Includes roles, answer protection, private images, personal progress, exams, review, flashcards, reports, archive/recovery, and AI staging/recovery.
- `npm run test:browser`: 11 Chromium student/admin cases covering phone/iPad/desktop in both themes, dashboard, Study/Review/Deep Dive, flashcards, exams/resume/flags/abandon, reports, JSON import, real local PDF cropping/image upload, role denial, and sign-out, using only fixtures.
- `tests/browser_preview.py`: built-app checks at the real preview-shaped origin using fake staging service responses; production requests are explicitly rejected. Covers the preview OAuth request/PKCE, callback/admin navigation, hostile return paths, missing-0009 attachment error/retry, and AI provider failure/retry, manual image-warning gate, persisted review, resume, and draft-only human approval. No real Google, Supabase, Gemini, or production write is made.
- Deno handler, timeout/recovery, and staging authorization suites plus maintained/standalone type checks; real provider requests are replaced with local mocks. Strict frontend typecheck and production build are also required before push.

To run the built preview regression, use **test-only values**:

```sh
VITE_SUPABASE_URL=http://127.0.0.1:54321 VITE_SUPABASE_PUBLISHABLE_KEY=public-test-key VITE_STAGING_SUPABASE_URL=https://staging.supabase.co VITE_STAGING_SUPABASE_PUBLISHABLE_KEY=staging-test-placeholder VITE_PRODUCTION_SUPABASE_URL=https://production.supabase.co npm exec vite build -- --outDir work/preview-test-dist
npm exec vite preview -- --outDir work/preview-test-dist --port 5174
# In another terminal with tests/browser-requirements.txt installed:
python tests/browser_preview.py
```

## Remaining hosted blockers

At preparation time, no Supabase integration or staging credentials/project identity were connected to this environment. Consequently the actual staging project, Netlify preview environment variables, Auth allowlist/Site URL, 0009 installation, hosted Storage signing, staging Edge Function/secrets, real Google callback, and real Gemini processing could not be verified or changed. The Supabase connection was requested without requesting secret values in chat.

Direct live preview inspection was blocked by the managed environment's proxy with a CONNECT 403 before reaching Netlify; the cloud browser also failed to open a tab. This is not evidence that the Netlify preview itself returns 403. Permit `deploy-preview-4--poetic-daffodil-d1058f.netlify.app` in the environment's outbound settings to enable live inspection. Do not work around this by disabling TLS or changing production networking/security.

Until the staging settings above are supplied, the repaired preview intentionally shows the isolation/setup message. A successful Netlify build does not prove backend readiness. Real student/admin/Google/Storage/Gemini acceptance remains blocked by these hosted prerequisites; local fixture passes are reported separately.
