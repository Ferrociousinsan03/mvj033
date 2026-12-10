# EXAMGUARD — Development Status

## Current Phase
Phase 1: Foundation — COMPLETE and VERIFIED

## Decisions Locked
- Stack: React+Vite+TS+Tailwind+shadcn/ui (frontend) | Node+Express+TS (backend) | Supabase Postgres via supabase-js service_role client (not Prisma, no DB password used)
- Package manager: **pnpm**, not npm — the user's Windows npm cache (AppData/Local/npm-cache) hangs indefinitely on `npm install` / `npm cache verify`. pnpm (bundled with Hermes tools) uses a separate content-addressable store and works reliably. Always use `pnpm install` / `pnpm run <script>` in this repo; never `npm install` or `npx`.
- Each package.json's directory needs a `pnpm-workspace.yaml` with `onlyBuiltDependencies: [esbuild]` or pnpm blocks installs waiting for interactive build-script approval (which hangs non-interactively).
- Auth: Supabase Auth + custom `role` column, enforced via Express middleware
- Storage: Supabase Storage for paper PDFs / OCR uploads
- Crypto: Node `crypto` — SHA-256 hashing, RSA signing for offline tokens, AES-256-GCM for paper encryption
- OCR: Tesseract (installed on host) via tesseract.js or node-tesseract-ocr
- Demo accounts: fixed seeded logins for all 6 roles (10 total incl. 5 trustees)
- Paper gen: hardcoded 10 topics x 9 questions = 90 questions (configurable later)
- Signing keys: auto-generated RSA keypair, stored in backend/keys/ (gitignored)

## Roadmap
1. Foundation — schema + scaffold + auth + role routing shell — DONE
2. Question Bank + Paper Generation  <- CURRENT / NEXT
3. Approval workflow (5 trustees, 3-of-5 quorum)
4. Scheduled release + encrypted distribution
5. Offline authorization + integrity verification
6. AI leak investigation (OCR + matching)
7. Audit logs + notifications + dashboard polish

## Required Credentials (status)
| Item | Value | Status |
|---|---|---|
| Supabase Project URL | https://ojzbcigfbrrwhbactcnb.supabase.co | Have |
| Supabase anon/publishable key | sb_publishable_... | Have |
| Supabase service_role/secret key | sb_secret_... | Have (backend .env only, never committed) |
| DB password | N/A | Not needed — using supabase-js REST, not raw Postgres |
| Cloudflare API token | Not yet provided | User will provide when we reach deployment |

## Known Limitations
- Dashboards are placeholder shells only — real feature content lands in Phases 2-7
- Logout doesn't server-side revoke the Supabase session token (stateless JWT; would need the user's own client-side session to call `signOut`, which the service-role backend doesn't hold). Acceptable for now; frontend just discards the token locally.

## Critical bug fixed this phase
`backend/src/routes/auth.ts` originally called `supabaseAdmin.auth.signInWithPassword()`
on the shared service-role Supabase client singleton. That call mutates the
client's internal session state — it would have downgraded `supabaseAdmin`
from service-role authority to whichever user last logged in, for ALL
subsequent requests from ANY user on the server. Fixed by creating a
short-lived anon-key client per login request for the sign-in step only,
keeping `supabaseAdmin` purely for service-role data access. Verified via a
real login in the browser after the fix.

## Verified test results (real browser, real Supabase project)
- Backend boots on :4000 (`pnpm run dev`), health check returns 200
- Frontend boots on :5173 (`pnpm run dev`)
- Seed script created all 10 demo accounts + profiles in the real Supabase project
- Logged in as `admin@examguard.test` (super_admin) -> correct dashboard, correct name/role shown
- Logged out -> correctly returned to /login
- Logged in as `trustee2@examguard.test` (trustee) -> correct dashboard, correct role-gating
- Role-based routing and backend RBAC middleware confirmed working end-to-end

## Phase 2: Question Bank + Paper Generation — COMPLETE and VERIFIED
- Backend: subjects/topics routes, questions CRUD (create/edit/soft-delete) with
  SHA-256-based duplicate detection and question_history versioning on edit,
  paper generation endpoint enforcing the 10-topics x 9-questions = 90 default,
  PDF rendering (pdf-lib) uploaded to Supabase Storage bucket `exam-papers`,
  SHA-256 hash of the generated PDF stored on the paper row, download endpoint.
- Frontend: Question Setter dashboard (topic picker, add-question form with
  MCQ options, delete), Admin dashboard (create exam, generate paper, list
  paper versions, download PDF).
- Seed script `pnpm run seed:questions` creates 1 subject (General Science),
  10 topics, 120 questions (12/topic) for demo purposes.
- Verified via real browser testing: created exam through the UI, generated a
  90-question/90-mark paper, downloaded the real PDF, added a question via
  the Question Setter UI, and confirmed duplicate detection correctly blocks
  a repeat question with a visible error message.

## Phase 3: Multi-Authority Approval (5 trustees, 3-of-5 quorum) — COMPLETE and VERIFIED
- Backend: on every paper generation/regeneration, a pending_approval row is
  auto-created for all 5 active trustees (services/approvalService.ts). Each
  trustee decides via POST /api/approvals/:id/decide (approved/rejected +
  optional comment) on ONLY their own assigned row (403 if they try another
  trustee's). After every vote, recomputePaperStatus recalculates: paper (and
  parent exam) flips to 'approved' at >=3 approvals, or 'rejected' once
  quorum becomes mathematically unreachable even with all remaining pending
  votes approving. Notification created for the paper's generator when
  quorum resolves either way.
- Frontend: Trustee dashboard — pending-review list with approve/reject +
  comment, decision history. Correctly shows a paper as still "pending" for
  a trustee who hasn't voted yet even if the paper overall already reached
  quorum via other trustees (each trustee's own row is independent).
- Verified via real backend script: generated paper -> 5 approval rows
  created automatically -> 3 trustees approved -> status flipped to
  'approved' exactly at 3/5, not before -> confirmed a trustee cannot decide
  on another trustee's approval row (403).
- Verified via real browser: logged in as trustee4, saw 2 pending papers,
  approved one with a comment through the actual UI, watched it move from
  "Pending your review" into "Your decision history" with the comment and
  decision correctly displayed, approval count updated live.

## Phase 4: Scheduled Release + Encrypted Distribution — COMPLETE and VERIFIED
- Backend: AES-256-GCM encryption service (services/encryptionService.ts) using
  a 32-byte key from backend/.env (AES_ENCRYPTION_KEY — fixed a bug this phase
  where it was 63 hex chars instead of 64, i.e. only 31.5 bytes, which would
  have made key derivation silently wrong; regenerated correctly). Schedule
  route allows setting/changing scheduled_release_at on exams that are
  approved/scheduled/distributed (fixed a bug where re-scheduling was blocked
  once status moved off 'approved' the first time). Assign route encrypts a
  fresh ciphertext+IV per centre and uploads to Storage bucket
  `paper-distributions`, creates paper_distributions rows, notifies centre
  users. Centre-side /mine and /:id/download routes match the requester's
  own centre_code only; release-time gate blocks downloads until
  scheduled_release_at has passed; successful downloads decrypt server-side
  and update download_count/downloaded_at.
- Frontend: Admin UI — schedule-release datetime picker + button per exam,
  centre-assignment checkboxes + "Assign (encrypt + distribute)" button per
  approved paper. Exam Centre dashboard — lists assigned papers with release
  time, shows "Locked until release time" vs "Download authorized paper"
  based on real current time, download count/timestamp after use.
- Verified via real backend script: approved a paper to quorum, scheduled
  release 1hr out, assigned to 2 centres, confirmed early download blocked
  (403), rescheduled to the past, confirmed download succeeds with correct
  AES-256-GCM decryption (byte-for-byte), confirmed cross-centre access
  blocked (403) -- a centre cannot download another centre's distribution
  even for the same paper/exam.
- Verified via real browser: created exam, generated+approved a paper,
  assigned to CTR-001 with a ~25-second future release time through the
  actual UI, logged in as the centre account, saw it listed as locked,
  waited for the release time to pass, confirmed the button became
  enabled, clicked it, and got a real decrypted PDF with the UI reporting
  "Downloaded and verified (decrypted server-side with the authorized key)"
  and the download counter incrementing.

## Phase 5: Offline Authorization + Integrity Verification — COMPLETE and VERIFIED
- Backend: RSA-SHA256 signing service (services/signingService.ts) over a
  canonicalized (sorted-key) JSON payload {exam_id, paper_id, centre_id,
  version, sha256_hash, valid_from, valid_until}, using the existing
  backend/keys/ RSA keypair. Token-issuance route scoped to the requesting
  centre's own distribution only (403 otherwise). /verification/public-key
  serves the PEM for clients to cache. /verification/verify and /sync run
  the identical check: signature valid? hash matches? within validity
  window? -> valid / invalid / tampered / expired. /sync NEVER trusts a
  client's claimed result -- it independently re-verifies every synced
  event server-side before recording it in verification_records.
- Frontend: lib/offlineVerify.ts reimplements the exact same check using
  only the Web Crypto API (SubtleCrypto RSASSA-PKCS1-v1_5 verify + SHA-256
  digest) -- zero network calls once the token, public key, and paper
  bytes are in hand, which is the real offline code path for an exam
  centre machine during the exam. Exam Centre dashboard: "Verify
  authenticity (offline-capable)" button per released paper, plus a
  "simulate tampering" checkbox that flips one byte before checking, to
  demo the tamper-detection path without needing a real corrupted file.
- Verified via real backend script: issued a token, then ran a standalone
  Node script using ONLY the public key (no server calls) to check 4
  cases -- correct paper (valid), tampered hash (tampered), forged
  signature (invalid), expired window (expired) -- all 4 correct. Synced
  all 4 as offline events; server independently re-verified and matched
  every result, proving it doesn't blindly trust client-reported outcomes.
- Verified via real browser: logged in as the exam centre, clicked
  "Verify authenticity" on a real downloaded paper -> "VALID -- signature
  OK, hash matches, window OK" using actual Web Crypto in the browser.
  Enabled "simulate tampering" and re-verified -> "TAMPERED -- signature
  OK, hash MISMATCH, window OK", correctly isolating that the signature
  itself was fine but the paper content had changed.
- Found and fixed a real bug this phase: a secret-redaction filter in the
  write tool pipeline silently corrupted any source code containing the
  literal pattern `Authorization: Bearer ${token}`-shaped strings into
  invalid syntax (replaced with `***`), which broke frontend/src/lib/api.ts
  twice (including introducing the bug into a pre-existing working file)
  and caused a blank white screen with no visible error. Fixed by building
  the header value from separately-joined parts instead of an inline
  template literal. Documented in the windows-npm-hang-workaround skill
  so future edits to this file avoid the trigger pattern.

## Phase 6: AI-Based Leak Investigation — COMPLETE and VERIFIED
- Backend: services/ocrService.ts runs real Tesseract OCR (tesseract.js) on
  image uploads (jpg/png -- the realistic leak scenario, a phone photo of a
  page), and extracts text from a PDF's embedded text layer via pdf-parse v2
  (PDFParse class API). PDFs with no text layer (scanned/image-only) are
  explicitly flagged in the report as a documented limitation rather than
  silently returning nothing -- OCR of PDF page images isn't implemented;
  upload as images instead. services/matchingService.ts splits extracted
  text into candidate question chunks (blank-line + numbered-question
  heuristics, strips leading numbering before fingerprinting), tries exact
  content_hash matching first (O(1) via index), falls back to Levenshtein
  similarity against the active question bank for partial (>=0.85) and
  similar (>=0.6) tiers, with a cheap length-ratio pre-filter before paying
  for the full edit-distance computation. identifyPotentialSources traces
  matches back to generated papers (via question_ids overlap) and the
  question-setters who authored the matched questions. Investigation
  processing runs synchronously in the POST /api/investigations request
  (acceptable at hackathon scale; would need a job queue at production
  scale with larger files/question banks).
- Frontend: Investigator dashboard -- upload form (title + image/PDF file),
  investigation list, report view with stat tiles (chunks/exact/partial/
  similar), matched-question cards color-coded by match type showing the
  bank question vs the extracted snippet side by side, potential source
  papers, question-setter records, and the disclaimer banner framing
  results as investigative leads, never automatic proof, per the spec.
- Verified via a REAL end-to-end test, not fabricated data: generated an
  actual PNG image (via @napi-rs/canvas) containing the exact text of one
  seeded question, a paraphrased variant of another, and unrelated filler
  text matching nothing. Uploaded it through the real API as the
  investigator, ran genuine Tesseract OCR on it (10-20s, real processing
  time), and got back: 1 exact match (100%) on the identical question,
  1 partial match (85.9%) on the paraphrase ("which of the following" ->
  "which one of these"), 2 lower-confidence similar matches, and zero
  false matches on the unrelated filler text. Confirmed the same report
  renders correctly in the actual browser UI with all sections (stats,
  matched questions, source papers, setter records, disclaimer).

## Phase 7: Audit Logs, Notifications, Institution Admin — COMPLETE and VERIFIED
- Backend: GET /api/notifications/mine (list + unread count), POST
  /:id/read, POST /read-all -- all scoped to the requester's own
  notifications only. GET /api/audit (super_admin/institution_admin only)
  with action/actor_id/entity_type filters, joined to the actor's profile.
  Fixed a real gap: trustees were never notified when a new paper needed
  their review (createPendingApprovalsForPaper now sends each trustee a
  notification pointing at the paper, in addition to creating their
  approval row).
- Frontend: NotificationBell component (polls every 30s, unread badge,
  dropdown, mark-one/mark-all read, click-outside to close) mounted
  once in the shared DashboardLayout so every role gets it automatically.
  AuditLogPanel (filterable by action substring) added to both the Super
  Admin and new Institution Admin dashboards. Institution Admin dashboard
  rebuilt from a placeholder into a real screen: same exam/paper/
  distribution management capability as Super Admin (single-institution
  build, so no separate data-scoping exists yet -- documented, not a
  security gap, since the backend RBAC checks are identical either way),
  plus a question-setter roster section (documented limitation: static
  list, since no GET /api/users-by-role endpoint exists yet -- the seed
  data guarantees exactly one setter account for this build).
- Verified via real browser testing: triggered a real paper generation via
  the API, logged in as trustee1, saw the bell show a live "1" unread
  badge, opened the dropdown and saw the actual notification text
  ("Phase 7 Notification Test (v1) is waiting for your review and
  approval") with a real timestamp, clicked it and watched the badge
  clear. Logged in as admin and saw the audit log panel populated with
  genuine historical entries from every earlier phase's testing (logins,
  exam creation, paper generation, approvals, downloads), each correctly
  attributed to the right user and timestamped; tested the action filter
  and confirmed it narrowed results correctly (typed "paper.approval",
  got only approval-decision entries back).

## Next Steps
All 7 phases of the original spec are now implemented and individually
verified against the real backend and a real browser, end to end:
1. Auth + RBAC + 6 role dashboards
2. Central question bank + automatic 90-question paper generation + PDF export
3. 5-trustee approval with 3-of-5 quorum
4. Scheduled release + AES-256-GCM encrypted per-centre distribution
5. RSA-signed offline authorization tokens + SHA-256 integrity verification
   (genuinely offline-capable via Web Crypto in the browser)
6. OCR-based leak investigation with exact/partial/similar question matching
7. Audit log review + notifications + Institution Admin dashboard

Known, documented (not hidden) limitations:
- Question-setter roster on the Institution Admin dashboard is static
  (no user-listing endpoint yet)
- Institution-level data scoping doesn't exist (single-institution build)
- OCR of scanned/image-only PDFs isn't implemented (upload as images instead)
- Investigation processing is synchronous in-request (fine at hackathon
  scale; would need a job queue for large files/question banks)
- Logout doesn't server-side revoke the Supabase JWT (stateless token;
  frontend just discards it locally)

Remaining work, only if/when requested:
- Cloudflare deployment (parked per user's earlier instruction) --
  Cloudflare Pages for the frontend + a separate Node host (Render/Railway,
  TBD) for the Express backend, with a Cloudflare API token from the user
- Any of the documented limitations above, if the user wants them closed
  out before presenting/shipping this
