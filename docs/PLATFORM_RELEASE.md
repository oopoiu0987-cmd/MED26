# MED26 platform upgrade — release report

Prepared on 13 November 2026. Source baseline: open [PR #3](https://github.com/oopoiu0987-cmd/MED26/pull/3), commit `230c27dd8a42bfd9fe240f200977b0a17f22a628`. The local update includes that work without merging or changing the remote PR. Nothing was pushed, published, deployed, billed, or applied to production.

## Implemented

| Area | Delivered behavior |
| --- | --- |
| Medical images | Private question/explanation attachments in Histology, Anatomy, Pathology, Radiology, ECG, clinical photographs, and medical graphs. Admin preview, replacement, removal, category, alt text, and explicit human verification. Local decoding and WebP re-encoding strip metadata; MIME/size/pixel bounds, scoped paths, a private bucket, RLS, and short signed URLs protect access. |
| PDF cropping | Local PDF.js rendering of a selected page from the original bank PDF, bounded raster size, percentage rectangle selection, image preview, and separate manual approval before upload. No AI or paid image service. |
| Learning surfaces | Images in Study, bank/global Review, Exam, Deep Dive, and submitted results. Explanation images, rationales, and High-Yield sections are protected during the signed-in user's open exam. |
| Student dashboard | One server aggregation for distinct answered questions, latest-answer accuracy, correct/incorrect totals, course performance, lecture completion, strong/weak topics, recent activity, observed streak, weekly events, due reviews, and continuation to the last studied bank. Empty states show no invented statistics. Recommendations rank lectures after at least three saved answers; strengths require at least 80% accuracy. |
| Smart review | Existing bookmarks and incorrect-answer notebooks are retained; a global queue adds difficult questions and due questions. Server-persisted spacing returns mistakes after ten minutes and progressively spaces correct answers up to sixty days. Legacy incorrect answers enter the queue without fabricated attempt history. Review mode permits a fresh answer; opening saved feedback no longer records another attempt. |
| Flashcards | Admin-created, editable decks under a lecture/course, draft/published access inherited from parents, front/back flipping, keyboard operation, four recall grades, persistent review dates and intervals, and free-study access for guests. No AI service is involved. |
| Exam simulator | Selection across published courses/lectures, question count, timed/untimed operation, optional random order, navigation grid, flags, server saves/resume, guest local saves, submission confirmation, and lecture-level results. Answer writes are serialized; failed saves must be retried before submission. Server clocks enforce deadlines. A deliberately confirmed abandon action closes an unavailable/untimed session without scoring it or changing study progress, retaining its saved answers. |
| Answer protection | Existing answer-column restrictions remain. Signed-in active-exam questions cannot reveal answers through Study feedback, saved feedback, Deep Dive, guest scoring, or explanation metadata/assets. Results recheck current publication/archive access. Editing or archiving questions used by an open exam is blocked. |
| Administration | Real content counts; content search; archived/active filtering; confirmed bulk archive/restore; question recovery without deleting progress/bookmarks; exact normalized-stem duplicate warnings; content and import audit actions with actor/time; existing owner-only role management. Student directory access is restricted to the owner and the current user. |
| Error reports | Students submit bounded reports; duplicate open reports and excessive submissions are prevented. Admins process open/in-review/resolved/dismissed status with a resolution note. Students can read their own report status and the reply under “بلاغاتي” in Review; other students cannot read them. |
| Arabic/English | Original stems/options and existing explanations are retained. Separate editable Arabic academic rationales and High-Yield sections add English medical terminology using the established direction/isolation rendering. No bulk rewriting or automatic translation of legacy medical content. |
| Visual design | Original MED26 Jazan University logo, Arabic welcome, Midnight Purple Glass colors, and both themes are retained. Responsive cards, existing skeleton/notice/dialog components, chart/progress surfaces, accessible labels, keyboard dialogs, fullscreen image viewing, and reduced-motion support are reused and extended. No medical cross symbols or new decorative assets. |
| Security/performance | Additive 0009 only; private tables and storage policies; server authorization; no client service credentials; account-bound route remounting clears prior learning UI on sign-out/account change. Dashboard aggregation, bounded queries, deck-scoped review lookups, viewport-triggered media loading, resized images, and lazy-loaded admin/student/PDF screens reduce unnecessary work. Dependencies are pinned and updated to clear the available audit advisories. |

PR #3's Gemini model, exact CORS origins, quotas, safe diagnostics, resumable processing/recovery, human approval, standalone function, and migrations 0001–0008 are preserved. JSON import and manual content management remain independent of Gemini availability. AI Smart Import is visibly experimental.

## Validation

| Check | Result and scope |
| --- | --- |
| `npm test` | **29 passed**, including the original 25 import/rules tests and new timed/untimed URL validation and guest persistence/corruption cases. |
| `npm run test:sql` | **All nine migrations and four regression files pass** in disposable in-memory PostgreSQL (PGlite). Existing AI import/recovery and protected count regressions are retained. New assertions cover role/grant denial, personal-data isolation, draft/parent/archived image and card denial, latest-answer dashboard/weekly/streak statistics, non-mutating feedback, SRS, card scheduling, reports/resolution, custom exams, untimed resume, flags, active-exam answer blocking, idempotent scoring, archive/restore/progress retention, timed expiry, abandon ownership, saved-answer retention, and audit events. |
| Importer Deno tests | **2 suites passed**, with mocked Supabase/Gemini, including authentication/CORS/role/provider error cases and the six-page timeout/recovery fixture. |
| Deno type checks | Maintained `supabase/functions/ai-import/index.ts` and complete `docs/deployment/ai-import.ts` pass. |
| `npm run typecheck` | Passed with strict TypeScript. |
| `npm run build` | Production build passed. PDF.js is loaded only for cropping and remains a substantial on-demand download; build chunk-size warnings are informational. |
| Browser automation | Chromium checks cover 390×844 phone, 820×1180 iPad viewport, and 1440×1000 desktop in light and dark themes. Student flows include dashboard, card grading, review/feedback, image zoom, reporting/status, configurable exam selection, saves, flags, reload/resume, confirmation and results. Admin checks exercise reports, decks, bulk archive, logs, real local PDF rendering/cropping, image verification/upload, and mobile layout. Additional checks cover student staff-route denial, guest empty statistics/Study/local progress, original JSON import, Deep Dive, and sign-out. |
| Dependency audit | `npm audit` reports **0 vulnerabilities** across production and development dependencies at verification time. This is a registry audit, not a guarantee against undiscovered vulnerabilities. |
| Preservation | Migrations 0001–0008, the JSON importer component, AI function/core/handler, standalone function, quotas, and CORS configuration are unchanged from PR #3. |

The browser tests use **mocked Supabase/Auth/Storage responses and synthetic learning data**. Screenshots are UI evidence with those fixtures, not real student statistics. PDF rendering and cropping use real PDF.js and a locally generated PDF; no provider call is made. SQL tests run real PostgreSQL policy/function logic against the minimal auth/storage contracts in `tests/bootstrap.sql`; they do not connect to hosted Supabase, Storage signing, Google OAuth, or Gemini.

Reproduce locally:

```sh
npm ci
npm test
npm run test:sql
npm run typecheck
npm run build
```

For browser checks, install the free test-only Python requirements and Chromium, then start the app with **test values only** in one terminal:

```sh
python -m pip install -r tests/browser-requirements.txt
python -m playwright install chromium
VITE_SUPABASE_URL=http://127.0.0.1:54321 VITE_SUPABASE_PUBLISHABLE_KEY=public-test-key npm run dev -- --host 0.0.0.0
```

In another terminal, run `npm run test:browser`. The script intercepts the loopback service URL; it requires no real Supabase instance or credentials. It writes fixture screenshots under `work/screenshots`. `MED26_CHROMIUM` can select a local Chromium executable. Independent viewport/theme cases run with bounded concurrency. For importer tests/type checks, use Deno with the existing `supabase/functions/ai-import/deno.json` configuration; no Gemini key is needed for mocked tests.

## Limitations and unverified release gates

- **Hosted production verification remains outstanding.** No live user session, production database credentials/logs, original failing PDF, or provider telemetry was available. Google OAuth redirects, hosted Storage signing/RLS, the actual 403 incident, and real Gemini reliability cannot be claimed as verified. The [deployment guide](PLATFORM_DEPLOYMENT.md) explains the observed code paths and safe checks without weakening CORS/authentication.
- Chromium iPad/phone viewports do not establish physical Safari/iOS compatibility. A physical iPad Safari test, including PDF.js and Google login, remains a release gate. Use current browsers and a supported Node 22/24 build environment.
- Weekly attempt events begin at migration 0009. Older progress supplies only its actually stored latest-answer snapshots and observed dates; missing historical attempts, streak days, and past weekly activity cannot be reconstructed honestly. Total answered/accuracy use currently available questions and their latest saved answers, rather than claiming a complete lifetime count of every attempt.
- Image URLs authorize retrieval for sixty seconds. Previously retrieved/downloaded images cannot be revoked retroactively. Draft/unpublished access is checked before issuing new URLs; removal/unpublishing prevents later authorization. Question images are available to guests when published; rich explanation assets/extra structured details require sign-in. Existing guest text explanations remain available.
- PDF cropping is a manual local raster tool. Encrypted, malformed, unsupported, or very large PDFs can fail; manual image upload remains available. It does not automatically find/crop figures, diagnose images, or repair missing AI images. Existing importer image warnings and human approval remain mandatory. Verify visible patient identifiers manually; re-encoding removes metadata, not visible text.
- Ordinary question archive/restore preserves learning records. Existing confirmed **subject/lecture/bank deletion**, explicit JSON **replace**, deck deletion, and card deletion remain destructive as their existing/manual workflows state. Removed storage files have no automatic recovery. Unreferenced private files from interrupted uploads or failed cleanup need normal administrator housekeeping.
- Review queues intentionally return the first 200 priority questions, content search/log/report screens are bounded, catalog/deck/card queries are bounded to documented screen limits (catalog/lecture/card queries up to 1000, decks up to 500). Refreshing review fetches the next due batch after scheduling changes. Very large curricula will need pagination beyond these bounds.
- Duplicate warnings use normalized exact stems, not semantic similarity. The owner's role directory is preserved; audit rows store stable actor IDs rather than exposing student profile details to every admin.
- Arabic scientific additions are human-authored fields; no paid or speculative AI rewriting, automatic medical fact correction, or fabricated explanations were added. A content editor must supply/verify them.

## Release checklist

- [x] Preserve PR #3 source and existing migrations/importer behavior.
- [x] Deliver one consolidated migration after 0008 and an unchanged standalone Edge Function.
- [x] Complete local unit, SQL, importer, type, production-build, dependency, and browser checks; include screenshots and reproducible tests.
- [x] Keep credentials server-side and enable no billing or paid services.
- [ ] Review the coordinated commits and source package.
- [ ] Back up and validate 0009 in staging; apply it once to the selected project only after review.
- [ ] Perform live owner/admin/student/guest, Storage, OAuth, physical iPad/Safari, CORS/403, and original importer checks in the consolidated [iPad deployment guide](PLATFORM_DEPLOYMENT.md).
- [ ] Obtain the owner's deliberate approval before merging or releasing the frontend/any necessary existing Edge Function.
- [ ] Complete the production smoke check and confirm existing content/progress after the approved release.

The remaining unchecked items require deliberate live-environment validation/release; no hidden production action has been performed.
