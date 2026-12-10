# EXAMGUARD — Project Context

Secure exam-paper lifecycle management system. Full spec in docs/SPEC.md.

## Stack
- frontend/: React + Vite + TypeScript + Tailwind CSS + shadcn/ui
- backend/: Node.js + Express + TypeScript
- Database: Supabase Postgres, accessed via `@supabase/supabase-js` using the
  SERVICE ROLE key on the backend ONLY. Never use raw Prisma/pg — no DB
  password is configured; all backend DB access goes through the supabase-js
  client against the REST/PostgREST layer.
- Auth: Supabase Auth (email/password). Custom `role` enum column on
  `public.profiles` drives RBAC, enforced in Express middleware
  (backend/src/middleware/auth.ts), never trust the frontend for role checks.
- Storage: Supabase Storage buckets for PDFs and uploaded investigation files.
- Crypto: Node's built-in `crypto` module. AES-256-GCM for paper encryption,
  RSA-SHA256 for offline authorization token signing (keys in backend/keys/,
  already generated — do not regenerate or overwrite).
- OCR: tesseract.js (pure JS, no native binary dependency issues) for the
  leak-investigation module.

## Credentials
Both backend/.env and frontend/.env already exist with real Supabase
credentials filled in. DO NOT print, log, cat, or echo the contents of any
.env file at any point, in any tool output, commit, or response. Reference
process.env.VAR_NAME / import.meta.env.VITE_VAR_NAME in code only.

## Database
Schema already created in Supabase via database/001_init.sql (6 user roles,
questions, topics, subjects, exams, papers, paper_approvals,
paper_distributions, authorization_tokens, verification_records,
investigations, investigation_matches, audit_logs, notifications,
institutions, exam_centres, profiles). RLS is enabled with zero policies on
every table — by design, only the service_role key (backend) can read/write;
the frontend NEVER talks to Supabase directly for app data, only for Auth
(sign in / sign up / session).

Read database/001_init.sql before writing any backend code that touches the
DB, to get exact column names and types. Do not alter this file; if a schema
change is needed, create a new numbered migration file instead and tell the
user to run it.

## Code conventions
- TypeScript strict mode everywhere.
- Backend: one route file per feature under backend/src/routes/, one service
  file per concern under backend/src/services/ (e.g. cryptoService.ts,
  pdfService.ts, ocrService.ts, matchingService.ts).
- All Express routes requiring auth go through middleware/auth.ts
  (verifies Supabase JWT) then middleware/requireRole.ts (checks
  profiles.role against an allowlist for that route).
- Every state-changing action (create/update/approve/download/verify) must
  insert a row into audit_logs via a shared helper (services/auditService.ts).
- Frontend: React Router with role-gated routes; one dashboard layout per
  role under frontend/src/pages/dashboards/; shared UI in
  frontend/src/components/ui/ (shadcn conventions).
- No placeholder/fake data presented as if real — if a feature isn't wired to
  the backend yet, show a clear "not implemented" state, never fabricated
  numbers.

## Demo accounts
Phase 1 must seed exactly 6 demo accounts, one per role, via a seed script
(backend/src/scripts/seed.ts) using Supabase Admin Auth API
(supabase.auth.admin.createUser) since we have the service role key:
- admin@examguard.test / Password123! → super_admin
- institution@examguard.test / Password123! → institution_admin
- setter@examguard.test / Password123! → question_setter
- trustee1@examguard.test .. trustee5@examguard.test / Password123! → trustee (x5, for the 3-of-5 quorum)
- centre@examguard.test / Password123! → exam_centre
- investigator@examguard.test / Password123! → investigator

## Current phase
Phase 1: Foundation. Scope for THIS phase only:
1. Backend scaffold: Express+TS, health check route, Supabase client setup
   (backend/src/lib/supabase.ts), auth middleware, requireRole middleware,
   auth routes (login/logout/me), seed script for the 6(+4 extra trustee)
   demo accounts.
2. Frontend scaffold: Vite+React+TS+Tailwind+shadcn/ui, Supabase client
   setup, login page, auth context/hook, protected route wrapper, one
   placeholder dashboard page PER ROLE (6 dashboards) that just shows the
   logged-in user's name/role/email — real feature content comes in later
   phases.
3. Both must run locally: backend on :4000, frontend on :5173, with CORS
   configured so frontend can call backend.
4. Write a root README.md with exact setup/run instructions.

Do NOT build question bank, paper generation, approvals, distribution,
OCR, or any later-phase feature yet — placeholder dashboard shells only.
