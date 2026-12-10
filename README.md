# EXAMGUARD

Secure Examination Paper Management & Leak Intelligence System.

Full feature spec: [`docs/SPEC.md`](docs/SPEC.md). Build progress and
architecture decisions: [`DEVELOPMENT_STATUS.md`](DEVELOPMENT_STATUS.md).

## Stack

- **Frontend**: React + Vite + TypeScript + Tailwind CSS
- **Backend**: Node.js + Express + TypeScript
- **Database**: Supabase (Postgres), accessed from the backend via
  `@supabase/supabase-js` with the service-role key (no raw DB
  password / Prisma — all data access goes through Supabase's REST layer)
- **Auth**: Supabase Auth + a custom `role` column for RBAC
- **Crypto**: Node `crypto` — SHA-256 hashing, RSA-SHA256 signing for
  offline authorization tokens, AES-256-GCM for paper encryption
- **OCR**: Tesseract, for the leak-investigation module (later phase)

## One-time setup

1. **Database schema** — open your Supabase project → SQL Editor → New
   query → paste the full contents of `database/001_init.sql` → Run.
   You should see a final row: `EXAMGUARD schema created successfully`.

2. **Install dependencies**:
   ```bash
   cd backend && npm install
   cd ../frontend && npm install
   ```

3. **Environment variables** — both `backend/.env` and `frontend/.env`
   already contain the Supabase project URL and keys. Nothing to edit
   unless you rotate keys.

4. **Seed demo accounts** (run once, after the schema exists):
   ```bash
   cd backend && npm run seed
   ```
   Creates 10 accounts (one per role, 5 trustees for the 3-of-5 quorum),
   all with password `Password123!`.

## Running locally

Two terminals:

```bash
# Terminal 1 — backend, http://localhost:4000
cd backend && npm run dev

# Terminal 2 — frontend, http://localhost:5173
cd frontend && npm run dev
```

Open http://localhost:5173 and log in with any demo account listed on the
login screen.

## Demo accounts

| Email | Role | Password |
|---|---|---|
| admin@examguard.test | Super Administrator | Password123! |
| institution@examguard.test | Institution Administrator | Password123! |
| setter@examguard.test | Question Setter | Password123! |
| trustee1@examguard.test .. trustee5@examguard.test | Trustee (x5) | Password123! |
| centre@examguard.test | Examination Centre | Password123! |
| investigator@examguard.test | Investigator | Password123! |

## Project structure

```
examguard/
├── frontend/   React app — login, role-based dashboards
├── backend/    Express API — auth, business logic, crypto, OCR
├── database/   SQL migrations (run manually in Supabase SQL Editor)
└── docs/       Original feature spec
```

## Current status

Phase 1 (Foundation) — auth, role-based routing, and dashboard shells for
all 6 roles. See `DEVELOPMENT_STATUS.md` for the full roadmap and what's
built so far.
