/**
 * Seeds 3 demo exam centres and links the existing centre@examguard.test
 * profile to the first one via centre_code.
 *
 * Run with: pnpm run seed:centres   (from backend/)
 */
import dotenv from 'dotenv';
dotenv.config();

import { supabaseAdmin } from '../lib/supabase';

const CENTRES = [
  { name: 'City Central Examination Centre', centre_code: 'CTR-001', address: '12 Main Street' },
  { name: 'Northside Examination Centre', centre_code: 'CTR-002', address: '48 North Road' },
  { name: 'Riverside Examination Centre', centre_code: 'CTR-003', address: '7 River Lane' },
];

async function main() {
  console.log('Seeding exam centres...\n');

  for (const c of CENTRES) {
    const { data: existing } = await supabaseAdmin
      .from('exam_centres')
      .select('id')
      .eq('centre_code', c.centre_code)
      .maybeSingle();

    if (existing) {
      console.log(`SKIP  centre already exists: ${c.centre_code}`);
      continue;
    }

    const { error } = await supabaseAdmin.from('exam_centres').insert(c);
    if (error) {
      console.error(`FAIL  could not create ${c.centre_code}:`, error.message);
    } else {
      console.log(`OK    created centre: ${c.name} (${c.centre_code})`);
    }
  }

  console.log('\nDone. centre@examguard.test maps to CTR-001 via profiles.centre_code.');
}

main()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error('Seed script crashed:', err);
    process.exit(1);
  });
