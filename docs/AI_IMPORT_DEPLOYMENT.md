# MED26 Phase 7 — iPad deployment and verification

This change is **not deployed**. No production data was read or changed. Do not merge the PR or publish the frontend until you have reviewed it. The steps below are manual deployment instructions, not actions already performed.

## Files to use

- **Complete, standalone Edge Function:** [deployment/ai-import.ts](deployment/ai-import.ts). Paste the entire file into `index.ts` in the Supabase dashboard. It contains all application code and pinned, free npm imports; no local files are needed for this dashboard version.
- **Required additive SQL:** [0007_ai_import.sql](../supabase/migrations/0007_ai_import.sql). Apply once, after existing migrations 0001–0006. It creates staging tables, RPCs and a new private bucket. It does not alter existing questions, accounts, progress, answer grants or RLS policies.
- **Required reliability update:** [0008_ai_import_recovery.sql](../supabase/migrations/0008_ai_import_recovery.sql). For an existing Phase 7 installation, apply **only 0008** once; do not rerun 0007. First-time installs apply 0007 then 0008. This adds durable checkpoints and bounded recovery to AI staging, without changing question banks, existing results or RLS.
- Maintained function sources: [index.ts](../supabase/functions/ai-import/index.ts), [handler.ts](../supabase/functions/ai-import/handler.ts), [core.ts](../supabase/functions/ai-import/core.ts). Regenerate the standalone source with `node scripts/build-ai-import-dashboard.mjs` after changes.
- [config.toml](../supabase/config.toml) records the equivalent CLI configuration. Dashboard deployment requires setting the JWT verification toggle manually as described below.

## Step-by-step on an iPad

1. Open this PR in Safari. Open each file above in a separate tab. Use GitHub's **Raw** view to copy its full plain text. Safari's **aA → Request Desktop Website** can help with GitHub and the Supabase editor. Keep the tabs available in Split View. Do not copy rendered line numbers or Markdown fences.
2. Open [Supabase Dashboard](https://supabase.com/dashboard), sign in, and select the **existing MED26 project**. Confirm the project name/reference before making changes. Use a staging project with the existing migrations first if available; a paid plan is not required.
3. Pause AI processing in the app and allow outstanding 100-second leases to expire. Open **SQL Editor → New query**. If Phase 7 already works, paste only the complete `0008_ai_import_recovery.sql` file and tap **Run** once. For a fresh install, apply 0007 once first, then 0008. Do not rerun previously applied migrations. Both scripts are transactional. Migration 0008 retires old worker claim/finish entry points, so deploy the regenerated function promptly after applying it; older function code fails closed during this update rather than mixing checkpoint formats. Completed results and pending jobs are retained; no bank backfill is needed. If SQL fails, resolve the error without deleting existing objects. Do not run test fixtures on production.
4. Open **Storage**. Confirm a new **private** bucket named `ai-import-pdfs` exists with a 20 MiB limit and `application/pdf` MIME restriction. Leave `question-pdfs` and its policies unchanged.
5. Open **Edge Functions → Secrets**. Confirm that the secret **name** `GEMINI_API_KEY` already exists. Do not reveal, copy, replace, paste into chat, or add it to frontend/Netlify variables. The function reads it only using `Deno.env.get` on the server. Supabase supplies `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` automatically; do not copy these to the browser either. If the existing Gemini secret is missing, stop deployment and have the project owner restore it through their normal secret-management process; never share it in chat.
6. CORS is fixed in the deployable source to these exact origins: `https://poetic-daffodil-d1058f.netlify.app` and `https://deploy-preview-3--poetic-daffodil-d1058f.netlify.app`. No origin environment variable is required or honored. All other origins, including missing/`null` origins, are rejected with 403; allowed OPTIONS requests return an empty 204 with the exact origin echoed. The preview separator is two ASCII hyphens (`--`), as required by Netlify, rather than a typographic en dash.
7. The source pins the manually verified **`gemini-3.6-flash`** model. `AI_IMPORT_MODEL` does not override it and there is no automatic fallback. Keep Google billing disabled; do not upgrade on quota errors.
8. Open **Edge Functions → Deploy a new function → Via Editor**. Name the function **`ai-import`** exactly. If this name already exists, review its existing code before replacing it. Remove the template in `index.ts` and paste **all** of `docs/deployment/ai-import.ts` from step 1. This single file includes the schema, validation, PDF slicing and handler. It intentionally contains no Gemini key value.
9. Tap **Deploy function**. Wait for success. Open the function's **Details** tab and turn **Verify JWT** (sometimes labeled “Enforce JWT Verification”) **off**, matching `supabase/config.toml`. Authentication remains mandatory: the handler calls Supabase Auth `getUser` with the bearer JWT and reads the user's current database role on **every** request. This supports current asymmetric user JWTs; do not remove these server checks. Unauthenticated calls still receive 401, and students/anonymous users receive 403.
10. In the dashboard **Test** panel, include an `Origin` header matching one of the two allowed origins, then send a POST request with `Content-Type: application/json`, no user JWT, and body `{"action":"list","bankId":"00000000-0000-0000-0000-000000000000"}`. Expect **401** for an allowed origin without a user JWT; missing/disallowed origins receive **403**. An anon API key is not a staff user JWT. Test authenticated behavior from the application; do not paste session tokens into shared documents or chat.
11. After reviewing this PR, use your normal approved frontend release process. This implementation has not merged or deployed the app. Existing Netlify public Supabase frontend configuration is sufficient; no Gemini variable belongs in Netlify or the Vite build.
12. Sign in as an existing MED26 owner/admin. In a **new unpublished test bank**, tap **الاستيراد الذكي بالذكاء الاصطناعي**. Select the attached PDF or upload a small non-sensitive PDF. Check the privacy notice, prepare the task, verify the displayed page coverage, then start processing. A real Gemini call consumes free quota; it is not part of this change's local tests.
13. Test extraction with a supplied answer key. If the key is elsewhere in the PDF, enter up to two original key-page numbers, e.g. `19,20`. Use “تجهيز رابط PDF للمراجعة”, then tap the two-minute source link to open the original PDF in another tab (works with iPad popup restrictions). Verify exact wording/options, ordering and answers against the PDF. Without supplied key evidence, the answer must be unset. Check an image-dependent or unclear item remains visible and blocked until a human resolves it.
14. Edit a question, choose its correct answer, acknowledge its warning if present, and tick its individual approval checkbox. Save the review. Close/reopen the dialog and resume the saved task to verify edits survive. Import only the approved selection. Verify the bank remains unpublished. Review it again before any separate, deliberate publish action.
15. On the same test bank, confirm the manual JSON importer, original PDF viewer, question editor, Study, Exam, Review and Deep Dive still work. Verify a student and a guest cannot invoke AI processing or read staging results. Do not run the SQL test fixtures against production.

Dashboard labels may move; the official [dashboard quickstart](https://supabase.com/docs/guides/functions/quickstart-dashboard), [secrets guide](https://supabase.com/docs/guides/functions/secrets), and [JWT verification guidance](https://supabase.com/kb/troubleshooting/edge-function-401-error-response) document these controls.

## Behavior and conservative limits

- Files: PDF header + parser validation, MIME/size metadata checks, exact storage path and uploader ownership checks for new uploads; existing attachments must match the bank's current `pdf_path`. Maximum 20 MiB and 100 pages. Encrypted/damaged PDFs fail closed. Native PDF vision supports scans when Gemini can read them. Password protection, very large images and illegible scans may require splitting/cleaning the source.
- Extraction covers every target page in two-page ranges, with one lookahead page for boundary-spanning stems. Up to two explicitly chosen answer-key pages accompany every range. Keys outside those pages/ranges are **not inferred**; the reviewer must resolve the missing answer. Images are never silently dropped: the prompt requests flagged placeholders and the preview keeps image-dependent questions. Images are not copied into final questions.
- Generation accepts 1–20 questions. To keep free usage bounded, it covers at most the first `2 × question count` pages (and never more than the file length). The actual coverage is shown before processing starts. Split a longer lecture to cover later sections. Generation counts are allocated across batches so the total must match exactly.
- Each Gemini request is inline native PDF, at most 8 MiB after slicing, structured JSON, and at most 16,000 output tokens. No paid batch API, grounding, tools, file-hosting service or automatic model fallback is used. A batch with more than 20 questions must fail rather than silently omit questions; split dense PDFs if necessary.
- Provider timeout: at most 65 seconds, shortened when the 125-second request work budget needs to reserve 35 seconds for persistence/response; Supabase HTTP operations: 10 seconds each. One invocation processes one logical batch or one adaptive page checkpoint. A 100-second database lease fences stale workers; after a hard runtime interruption, wait for the lease to expire and resume. Successes are committed per logical batch, or per page when adaptive mode is enabled. No long-running background isolate is required.
- Defaults: 3 new jobs/user/UTC day, 30 provider attempts/project/UTC day, at least 30 seconds between project-wide provider attempts, 3 attempts/current unfinished part, 60 requests/user/minute and 3 starts/user/minute. Failed provider attempts consume the local attempt quota. Real Google quotas may be lower and return 429; resume later without upgrading. The client pauses on errors and honors retry delays. UTC is the server quota boundary, independent of the device timezone.
- Owner-managed limits live in `public.ai_import_settings`; change them only through the Supabase SQL Editor. The migration constrains their range. A lower free-tier allowance should be reflected by **lowering** `calls_per_day` or **raising** `call_gap_seconds`. These counters are durable and shared by concurrent Edge instances.
- Jobs and completed batch JSON are service-only tables behind RLS. Results are limited to 5 MiB/job and 1,000 questions. Only the initiating authenticated staff user can resume/read/cancel/review/import a job. A different admin cannot read another admin's uploaded source through this workflow.
- Duplicate starts use a SHA-256 content fingerprint, bank, initiating user, mode, count and key pages. Retries return the same staged job. Normalized stem duplicates within the selection or current bank are skipped transactionally. Repeated final approvals return the saved count instead of inserting again. This is conservative exact-stem matching, not semantic similarity detection.
- Cancellation fences late results immediately; an already-dispatched Google request may finish and consume quota. Pause allows the current batch to finish, then stops further calls. Closing/reloading does not lose successful batches; reopen from the saved-task selector. Review edits persist only after **Save review**. Selection imports close the job; omitted items are not later imported from the same job.
- Final approval takes a bank lock and calls the existing **`replace_bank_questions(..., 'append')`** validator. It never uses replace mode and rejects a published bank. Detailed explanation, per-option explanations, high-yield point, page and review warning are preserved in the existing explanation field. Publishing remains a separate manual action.
- No document text, prompts, provider responses, tokens or credentials are logged by this function. PDFs and review drafts remain in private Supabase storage/staging until a project administrator applies their retention policy; there is no automatic deletion or cron setup in this migration. Failed uploads are removed where safely possible; interrupted browser uploads/jobs may need private-bucket housekeeping. Do not upload patient data.

## Local verification performed

- `npm test`: 25 tests, including structured output, role predicate, PDF header/limits, bounded plans, missing keys, original option order, image retention and malformed/incomplete outputs.
- `npm run typecheck` and `npm run build`.
- Deno type checks for the maintained function and standalone dashboard source.
- Deno handler tests with mocked Supabase/Gemini: missing/invalid JWT, student/guest/anonymous rejection, owner/admin success, origin checks, privacy consent, request-size limits, malformed PDFs, project rate limits, provider 429/503, timeout/truncation handling, structured native PDF request and completed-batch replay.
- All SQL migrations applied to a disposable PostgreSQL 17 container with minimal mocked Supabase auth/storage contracts. SQL assertions cover table/answer grants, role denial, file ownership and metadata, duplicate starts, exclusive leases, incomplete outputs, failure/retry behavior, quotas, cancellation, validated atomic append, published-bank rejection, duplicate approvals, counts and existing quiz RPCs. Existing question-count/RLS regression tests also pass.
- Chromium/Playwright at 390×844, 820×1180 and 1440×1000, including light and dark modes: privacy step, coverage before processing, provider-error retry, missing-answer/warning approval blocks, duplicates, LTR English fields, saved review and selected import, with no horizontal overflow or browser errors. A second browser test checks the real BankEditor route: admin access, student rejection, the AI dialog, existing manual JSON dialog, manual question editing/focus and the PDF action. Network behavior is mocked; no real document was sent to Google.

**Not live-tested:** the existing Supabase project's schema drift, hosted Storage API metadata/policies, Edge CPU/memory limits on real medical PDFs, real Gemini access/key/model entitlement, current project quotas, scan/OCR quality, scientific accuracy, and the final Netlify/Supabase integration. A representative real-project smoke test after manual deployment is still required. A model's `complete` flag and schema cannot prove semantic completeness or medical correctness; compare the preview against the original PDF before approval.

## Reproduce locally (no production connection)

Use Node 24+, npm, Docker, Deno and Chromium. `pdf-lib` is an Edge-only dependency; no new frontend dependency is required.

```sh
npm ci
npm test
npm run typecheck
npm run build
node scripts/build-ai-import-dashboard.mjs
deno check --config supabase/functions/ai-import/deno.json supabase/functions/ai-import/index.ts docs/deployment/ai-import.ts
deno test --allow-env --config supabase/functions/ai-import/deno.json supabase/functions/ai-import/handler.test.ts supabase/functions/ai-import/recovery.test.ts
```

For SQL, start a **new disposable** local container (never point this script at production):

```sh
docker run -d --rm --name med26-phase7-db -e POSTGRES_HOST_AUTH_METHOD=trust postgres:17-alpine
bash tests/run-sql.sh med26-phase7-db
```

For browser checks, install only the verification tools under ignored `work/`, start the fixture server in one terminal and run the test in another:

```sh
npm install --prefix work/tools playwright@1.56.1
VITE_SUPABASE_URL=http://127.0.0.1:54321 VITE_SUPABASE_PUBLISHABLE_KEY=test-placeholder npm run dev -- --port 5174
node tests/browser-ai.mjs
node tests/browser-bank.mjs
node tests/browser-recovery.mjs
```

The browser test uses `/usr/bin/chromium` and writes screenshots into ignored `work/screenshots/`. Its fixture is outside the production entry point. Fake values above are test placeholders, not credentials. The SQL bootstrap is a contract mock, not a complete hosted Supabase emulator.

Model/document references: [Google pricing](https://ai.google.dev/gemini-api/docs/pricing#gemini-3.6-flash), [native PDF understanding](https://ai.google.dev/gemini-api/docs/document-processing), [structured output](https://ai.google.dev/gemini-api/docs/structured-output). Checked 2026-11-12; verify the project's actual availability before processing.

## Bilingual explanations (PR #3 update)

New processing requests preserve the original English stems/options and request clear scientific Arabic with medical terms, drugs, receptors, abbreviations and mechanisms in English. Every option receives an Arabic rationale; High-Yield points are concise and bilingual. Unsupported facts and absent/conflicting answer keys must remain uncertain for human review. The preview edits explanations RTL and stems/options LTR. Saved explanations include every rationale, High-Yield point, source page, answer-key evidence and warning. Oversized explanations are rejected rather than truncated (the existing 5000-character validator still applies).

Study and Review share QuestionView; Deep Dive and the exam report use the same bilingual explanation renderer. Arabic text remains RTL even when its first word is English; English terminology is isolated LTR. Legacy English explanations retain automatic direction. No bank backfill, translation of saved records, database migration, or overwrite of existing explanations is performed. Existing staged drafts remain unchanged; the new prompt applies only to future processing requests. Regenerated standalone dashboard source matches the maintained core/handler; authentication, RLS, CORS, quotas and approval gates are unchanged.

Verification adds bilingual prompt/serialization/overflow tests, a PostgreSQL Unicode round-trip assertion and browser checks for RTL editing, LTR questions, complete serialized rationales and mixed-direction rendering. Medical accuracy and live Gemini/Supabase behavior still require manual review; no deployment was performed.

## Reconciled hosted fixes

The maintained handler and generated standalone source use the fixed two-origin allowlist and pinned `gemini-3.6-flash` above. Old `AI_IMPORT_ALLOWED_ORIGINS` / `AI_IMPORT_MODEL` secrets cannot expand access or switch models. Safe Gemini diagnostic events contain only `httpStatus`, the fixed `model`, a whitelisted `providerStatus`, and a fixed sanitized `reason`. Provider messages/details, raw responses, PDFs, API keys and tokens are never logged. Unknown/malformed errors receive a generic classification; timeouts log no exception text. Regression tests assert origin rejection/preflight behavior, model pinning despite environment overrides, and that simulated credential/document/provider text never appears in diagnostics. The subsequent reliability update below requires migration 0008; the CORS/model reconciliation itself did not require SQL. Hosted behavior has not been redeployed or retested by this change; the user's previously successful manual tests are not claimed as new automated validation.

## Reliability investigation and recovery

Repository inspection found that the previous 65-second fetch catch labeled every fetch failure a processing timeout, while the outer catch also mislabeled unexpected internal failures. HTTP 429 and all 5xx responses were both reported as provider_busy. After three attempts, retry_limit incorrectly received a 60-second Retry-After although waiting could not reset attempts. These code paths explain ambiguous symptoms; the live six-page document, raw provider response and hosted telemetry were not available, so this is not a claim to have established the specific live provider's root cause.

Current classifications separate provider_timeout (including response-body timeout), provider_network_error, provider_rate_limited (429), provider_unavailable (5xx), provider_rejected, internal_processing_error, persistence_error and hosted runtime/idle limits. Controlled failure-stage/code logs complement sanitized Gemini status diagnostics, without raw exceptions or document/provider content. Error persistence failures do not hide the original error; if a commit is uncertain, reload status after lease expiry instead of assuming it failed.

Runtime limits were verified on 2026-11-13 against [Supabase's official limits](https://supabase.com/docs/guides/functions/limits): free worker wall clock and request idle timeout are 150 seconds, memory is 256 MB and CPU time is 2 seconds excluding async I/O. The provider deadline stays capped at 65 seconds and the lease remains 100 seconds. A 125-second request budget reserves 35 seconds after provider work; slow setup shortens the allowed provider wait. This does not expand CPU/memory limits, and cannot catch a platform hard kill. After a hard kill, wait for the lease to expire and reload/resume; completed checkpoints remain durable. Dense or damaged real PDFs may still require splitting/compression, and actual hosted resource usage needs a live smoke test.

On provider timeout, legacy processing timeout, incomplete output or oversized batch, the current unfinished logical two-page batch switches to one target page per request. One lookahead page still preserves cross-boundary stems, and configured key pages still accompany the slice. Each successful page is saved in ai_import_batches.parts under its logical batch and page-part index. Only after every target page succeeds are ordered results assembled once and next_batch advanced. No completed batch is reset; stale leases/replayed partial results cannot overwrite checkpoints. Partial results are never approvable/importable.

Generation divides the original logical question allocation across page parts and validates the exact allocated count. If a part receives zero questions, it adds an explicit page-allocation warning and no Gemini request or provider quota charge; requested totals are preserved. Extraction processes every target page and never takes this zero-count shortcut. Prompt verbosity is reduced to 2–4 focused scientific Arabic sentences, one precise rationale per option and one bilingual High-Yield sentence, retaining source grounding, essential mechanisms and English terminology.

Retry exhaustion has no countdown and disables ordinary processing. The owner/admin who initiated the job may explicitly choose **استرداد محدود بدفعات أصغر — الاحتفاظ بالنتائج**: at most two recovery cycles per logical batch, each granting a fresh three-attempt window only for the unfinished part and waiting at least 60 seconds. Existing provider cooldowns are preserved. Shared project/day quota and minimum call-gap history are never reset or bypassed. Recovery itself makes no Gemini request. Successful page parts receive their own attempt window; finite page coverage and global daily limits bound all work. After recovery cycles are exhausted, results remain saved and the source/service configuration needs investigation rather than endless retries. Google quotas/billing settings remain unchanged.

New regressions simulate a six-page PDF with a provider timeout followed by single-page success; assert partial progress/order/no duplicate commits; verify source-page counts and complete aggregation; check PostgreSQL leases, recovery bounds, legacy exhausted jobs, quota preservation and zero-generation allocations; and verify in Chromium that retry exhaustion never displays a misleading timer and explicit recovery restores processing only after its real cooldown. These use local fixtures/mocks, not the live medical PDF or production Supabase project.

## PR #4 staging deployment (production remains fixed)

For staging-only origin configuration, project isolation, and the exact preview OAuth callback, see [PR4_PREVIEW_TESTING.md](PR4_PREVIEW_TESTING.md). The production default remains the two exact origins above; the old `AI_IMPORT_ALLOWED_ORIGINS` variable remains ignored. The new staging mode requires distinct project references and an explicit exact preview-origin list, and the regenerated standalone source must be deployed only to the identified staging project. This does not authorize replacing the production function.
