/**
 * Seeds 10 demo accounts (one per role, plus 4 extra trustees for the
 * 3-of-5 quorum) directly via Supabase Admin Auth API, then inserts a
 * matching row in public.profiles for each. Safe to re-run: skips users
 * that already exist.
 *
 * Run with: npm run seed   (from backend/)
 */
import dotenv from 'dotenv';
dotenv.config();

import { supabaseAdmin } from '../lib/supabase';
import { UserRole } from '../types/roles';

const DEMO_PASSWORD = 'Password123!';

interface SeedUser {
  email: string;
  full_name: string;
  role: UserRole;
  centre_code?: string;
}

const SEED_USERS: SeedUser[] = [
  { email: 'admin@examguard.test', full_name: 'Super Admin', role: 'super_admin' },
  { email: 'institution@examguard.test', full_name: 'Institution Admin', role: 'institution_admin' },
  { email: 'setter@examguard.test', full_name: 'Question Setter', role: 'question_setter' },
  { email: 'trustee1@examguard.test', full_name: 'Trustee One', role: 'trustee' },
  { email: 'trustee2@examguard.test', full_name: 'Trustee Two', role: 'trustee' },
  { email: 'trustee3@examguard.test', full_name: 'Trustee Three', role: 'trustee' },
  { email: 'trustee4@examguard.test', full_name: 'Trustee Four', role: 'trustee' },
  { email: 'trustee5@examguard.test', full_name: 'Trustee Five', role: 'trustee' },
  { email: 'centre@examguard.test', full_name: 'Exam Centre Operator', role: 'exam_centre', centre_code: 'CTR-001' },
  { email: 'investigator@examguard.test', full_name: 'Lead Investigator', role: 'investigator' },
];

async function findExistingUserByEmail(email: string) {
  // Supabase admin listUsers doesn't filter by email server-side in older
  // SDK versions, so we page through. Fine for a one-time seed script.
  let page = 1;
  const perPage = 200;
  while (true) {
    const { data, error } = await supabaseAdmin.auth.admin.listUsers({ page, perPage });
    if (error) throw error;
    const found = data.users.find((u) => u.email === email);
    if (found) return found;
    if (data.users.length < perPage) return null;
    page += 1;
  }
}

async function seed() {
  console.log('Seeding EXAMGUARD demo accounts...\n');

  for (const u of SEED_USERS) {
    let userId: string;

    const existing = await findExistingUserByEmail(u.email);
    if (existing) {
      userId = existing.id;
      console.log(`SKIP  auth user already exists: ${u.email}`);
    } else {
      const { data, error } = await supabaseAdmin.auth.admin.createUser({
        email: u.email,
        password: DEMO_PASSWORD,
        email_confirm: true,
      });
      if (error || !data.user) {
        console.error(`FAIL  could not create ${u.email}:`, error?.message);
        continue;
      }
      userId = data.user.id;
      console.log(`OK    created auth user: ${u.email}`);
    }

    const { error: profileError } = await supabaseAdmin
      .from('profiles')
      .upsert(
        {
          id: userId,
          full_name: u.full_name,
          email: u.email,
          role: u.role,
          centre_code: u.centre_code ?? null,
          is_active: true,
        },
        { onConflict: 'id' }
      );

    if (profileError) {
      console.error(`FAIL  could not upsert profile for ${u.email}:`, profileError.message);
    } else {
      console.log(`OK    profile ready: ${u.email} (${u.role})`);
    }
  }

  console.log('\nDone. Demo password for all accounts: ' + DEMO_PASSWORD);
}

seed()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error('Seed script crashed:', err);
    process.exit(1);
  });
