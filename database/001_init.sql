-- EXAMGUARD — Initial Schema (Phase 1)
-- Run this entire file in Supabase Dashboard → SQL Editor → New query → Run
-- Safe to re-run: uses IF NOT EXISTS / DROP ... IF EXISTS guards where sensible.

-- ========== ENUMS ==========

do $$ begin
  create type user_role as enum (
    'super_admin',
    'institution_admin',
    'question_setter',
    'trustee',
    'exam_centre',
    'investigator'
  );
exception when duplicate_object then null; end $$;

do $$ begin
  create type question_difficulty as enum ('easy', 'medium', 'hard');
exception when duplicate_object then null; end $$;

do $$ begin
  create type question_type as enum ('mcq', 'short_answer', 'long_answer', 'true_false', 'numerical');
exception when duplicate_object then null; end $$;

do $$ begin
  create type paper_status as enum (
    'draft', 'pending_approval', 'approved', 'rejected',
    'scheduled', 'released', 'distributed'
  );
exception when duplicate_object then null; end $$;

do $$ begin
  create type approval_decision as enum ('pending', 'approved', 'rejected');
exception when duplicate_object then null; end $$;

do $$ begin
  create type verification_result as enum ('valid', 'invalid', 'tampered', 'expired', 'unauthorized');
exception when duplicate_object then null; end $$;

-- ========== USERS / PROFILES ==========
-- Supabase Auth manages auth.users; we extend with a profile row.

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null,
  email text not null unique,
  role user_role not null,
  institution_id uuid, -- for institution_admin / question_setter / exam_centre scoping
  centre_code text,    -- for exam_centre role
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_profiles_role on public.profiles(role);

-- ========== INSTITUTIONS & EXAM CENTRES ==========

create table if not exists public.institutions (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  code text not null unique,
  created_at timestamptz not null default now()
);

create table if not exists public.exam_centres (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  centre_code text not null unique,
  institution_id uuid references public.institutions(id),
  address text,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

-- ========== SUBJECTS / TOPICS ==========

create table if not exists public.subjects (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  created_at timestamptz not null default now()
);

create table if not exists public.topics (
  id uuid primary key default gen_random_uuid(),
  subject_id uuid not null references public.subjects(id) on delete cascade,
  name text not null,
  created_at timestamptz not null default now(),
  unique (subject_id, name)
);

-- ========== CENTRAL QUESTION BANK ==========

create table if not exists public.questions (
  id uuid primary key default gen_random_uuid(),
  topic_id uuid not null references public.topics(id),
  question_text text not null,
  question_type question_type not null default 'mcq',
  difficulty question_difficulty not null default 'medium',
  options jsonb,           -- for MCQ: [{"key":"A","text":"..."}, ...]
  correct_answer text,
  marks integer not null default 1,
  created_by uuid references public.profiles(id),
  content_hash text not null, -- sha256 of normalized question_text, for duplicate detection
  version integer not null default 1,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_questions_topic on public.questions(topic_id);
create index if not exists idx_questions_hash on public.questions(content_hash);

create table if not exists public.question_history (
  id uuid primary key default gen_random_uuid(),
  question_id uuid not null references public.questions(id) on delete cascade,
  version integer not null,
  question_text text not null,
  options jsonb,
  correct_answer text,
  edited_by uuid references public.profiles(id),
  edited_at timestamptz not null default now()
);

-- ========== EXAMS & GENERATED PAPERS ==========

create table if not exists public.exams (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  subject_id uuid references public.subjects(id),
  created_by uuid references public.profiles(id),
  scheduled_release_at timestamptz,
  status paper_status not null default 'draft',
  created_at timestamptz not null default now()
);

create table if not exists public.papers (
  id uuid primary key default gen_random_uuid(),
  exam_id uuid not null references public.exams(id) on delete cascade,
  version integer not null default 1,
  question_ids uuid[] not null,        -- ordered list of question IDs (90 by default)
  total_marks integer not null,
  file_url text,                       -- Supabase Storage path to generated PDF
  sha256_hash text,                    -- hash of the generated PDF content
  status paper_status not null default 'draft',
  generated_by uuid references public.profiles(id),
  created_at timestamptz not null default now(),
  unique (exam_id, version)
);

create index if not exists idx_papers_exam on public.papers(exam_id);

-- ========== MULTI-AUTHORITY APPROVAL (5 trustees, 3-of-5 quorum) ==========

create table if not exists public.paper_approvals (
  id uuid primary key default gen_random_uuid(),
  paper_id uuid not null references public.papers(id) on delete cascade,
  trustee_id uuid not null references public.profiles(id),
  decision approval_decision not null default 'pending',
  comment text,
  decided_at timestamptz,
  created_at timestamptz not null default now(),
  unique (paper_id, trustee_id)
);

create index if not exists idx_approvals_paper on public.paper_approvals(paper_id);

-- ========== DISTRIBUTION TO EXAM CENTRES ==========

create table if not exists public.paper_distributions (
  id uuid primary key default gen_random_uuid(),
  paper_id uuid not null references public.papers(id) on delete cascade,
  centre_id uuid not null references public.exam_centres(id),
  encrypted_file_url text,       -- Storage path to AES-encrypted package
  encryption_iv text,            -- base64 IV used for AES-GCM
  assigned_by uuid references public.profiles(id),
  assigned_at timestamptz not null default now(),
  downloaded_at timestamptz,
  download_count integer not null default 0,
  unique (paper_id, centre_id)
);

-- ========== OFFLINE AUTHORIZATION TOKENS ==========

create table if not exists public.authorization_tokens (
  id uuid primary key default gen_random_uuid(),
  paper_id uuid not null references public.papers(id),
  centre_id uuid not null references public.exam_centres(id),
  token_payload jsonb not null,   -- {exam_id, paper_id, centre_id, version, valid_from, valid_until}
  signature text not null,       -- RSA signature (base64) over token_payload
  valid_from timestamptz not null,
  valid_until timestamptz not null,
  issued_at timestamptz not null default now(),
  revoked boolean not null default false
);

-- ========== OFFLINE VERIFICATION RECORDS (synced when back online) ==========

create table if not exists public.verification_records (
  id uuid primary key default gen_random_uuid(),
  token_id uuid references public.authorization_tokens(id),
  paper_id uuid references public.papers(id),
  centre_id uuid references public.exam_centres(id),
  verified_by uuid references public.profiles(id),
  result verification_result not null,
  computed_hash text,
  verified_at timestamptz not null, -- actual time of offline verification (client-reported)
  synced_at timestamptz,            -- when this record reached the server
  is_offline boolean not null default false,
  created_at timestamptz not null default now()
);

-- ========== AI LEAK INVESTIGATION ==========

create table if not exists public.investigations (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  investigator_id uuid not null references public.profiles(id),
  uploaded_file_url text not null,
  extracted_text text,
  status text not null default 'processing', -- processing | completed | failed
  report jsonb,  -- {matches: [...], suspected_sources: [...], confidence_summary: ...}
  created_at timestamptz not null default now(),
  completed_at timestamptz
);

create table if not exists public.investigation_matches (
  id uuid primary key default gen_random_uuid(),
  investigation_id uuid not null references public.investigations(id) on delete cascade,
  matched_question_id uuid references public.questions(id),
  matched_paper_id uuid references public.papers(id),
  match_type text not null,  -- exact | partial | similar
  similarity_score numeric(5,4),
  extracted_snippet text,
  created_at timestamptz not null default now()
);

-- ========== AUDIT LOGS ==========

create table if not exists public.audit_logs (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid references public.profiles(id),
  action text not null,         -- e.g. 'question.created', 'paper.approved', 'paper.downloaded'
  entity_type text,
  entity_id uuid,
  metadata jsonb,
  created_at timestamptz not null default now()
);

create index if not exists idx_audit_actor on public.audit_logs(actor_id);
create index if not exists idx_audit_created on public.audit_logs(created_at);

-- ========== NOTIFICATIONS ==========

create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  recipient_id uuid not null references public.profiles(id),
  title text not null,
  message text not null,
  type text not null default 'info', -- info | warning | alert
  is_read boolean not null default false,
  related_entity_type text,
  related_entity_id uuid,
  created_at timestamptz not null default now()
);

create index if not exists idx_notifications_recipient on public.notifications(recipient_id, is_read);

-- ========== ROW LEVEL SECURITY ==========
-- Backend uses the service_role key (bypasses RLS) for all writes/reads.
-- We still enable RLS on every table as defense-in-depth, with a default-deny
-- policy, since the frontend only ever talks through our backend, never directly
-- to Supabase with the anon key for sensitive tables.

alter table public.profiles enable row level security;
alter table public.institutions enable row level security;
alter table public.exam_centres enable row level security;
alter table public.subjects enable row level security;
alter table public.topics enable row level security;
alter table public.questions enable row level security;
alter table public.question_history enable row level security;
alter table public.exams enable row level security;
alter table public.papers enable row level security;
alter table public.paper_approvals enable row level security;
alter table public.paper_distributions enable row level security;
alter table public.authorization_tokens enable row level security;
alter table public.verification_records enable row level security;
alter table public.investigations enable row level security;
alter table public.investigation_matches enable row level security;
alter table public.audit_logs enable row level security;
alter table public.notifications enable row level security;

-- No policies are created, which means: with RLS enabled and zero policies,
-- all access via the anon/public key is denied by default. Only the
-- service_role key (used exclusively by our backend) bypasses RLS entirely.
-- This is intentional: all client traffic MUST go through our Express API.

-- ========== DONE ==========
select 'EXAMGUARD schema created successfully' as status;
