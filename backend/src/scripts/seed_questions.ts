/**
 * Seeds one demo subject ("General Science"), 10 topics, and 12
 * questions per topic (120 total — comfortably over the 9-per-topic
 * minimum needed to generate a 90-question paper, so repeated
 * generation runs can pick different random subsets).
 *
 * Run with: pnpm run seed:questions   (from backend/)
 */
import dotenv from 'dotenv';
dotenv.config();

import { supabaseAdmin } from '../lib/supabase';
import { hashQuestionText } from '../services/hashService';

const TOPIC_NAMES = [
  'Physics - Mechanics',
  'Physics - Electricity',
  'Chemistry - Organic',
  'Chemistry - Inorganic',
  'Biology - Cell Structure',
  'Biology - Genetics',
  'Mathematics - Algebra',
  'Mathematics - Geometry',
  'Computer Science - Algorithms',
  'Computer Science - Data Structures',
];

const QUESTIONS_PER_TOPIC = 12;

async function findSetterId(): Promise<string | null> {
  const { data } = await supabaseAdmin.from('profiles').select('id').eq('role', 'question_setter').limit(1).single();
  return data?.id ?? null;
}

async function main() {
  console.log('Seeding question bank demo data...\n');

  const setterId = await findSetterId();

  const { data: existingSubject } = await supabaseAdmin
    .from('subjects')
    .select('*')
    .eq('name', 'General Science')
    .maybeSingle();

  let subjectId: string;
  if (existingSubject) {
    subjectId = existingSubject.id;
    console.log('SKIP  subject already exists: General Science');
  } else {
    const { data, error } = await supabaseAdmin
      .from('subjects')
      .insert({ name: 'General Science' })
      .select()
      .single();
    if (error || !data) throw new Error('Failed to create subject: ' + error?.message);
    subjectId = data.id;
    console.log('OK    created subject: General Science');
  }

  for (const topicName of TOPIC_NAMES) {
    let topicId: string;

    const { data: existingTopic } = await supabaseAdmin
      .from('topics')
      .select('*')
      .eq('subject_id', subjectId)
      .eq('name', topicName)
      .maybeSingle();

    if (existingTopic) {
      topicId = existingTopic.id;
      console.log(`SKIP  topic already exists: ${topicName}`);
    } else {
      const { data, error } = await supabaseAdmin
        .from('topics')
        .insert({ subject_id: subjectId, name: topicName })
        .select()
        .single();
      if (error || !data) {
        console.error(`FAIL  could not create topic ${topicName}:`, error?.message);
        continue;
      }
      topicId = data.id;
      console.log(`OK    created topic: ${topicName}`);
    }

    const { count } = await supabaseAdmin
      .from('questions')
      .select('id', { count: 'exact', head: true })
      .eq('topic_id', topicId)
      .eq('is_active', true);

    if ((count ?? 0) >= QUESTIONS_PER_TOPIC) {
      console.log(`SKIP  topic "${topicName}" already has ${count} questions`);
      continue;
    }

    const toCreate = QUESTIONS_PER_TOPIC - (count ?? 0);
    for (let i = 0; i < toCreate; i++) {
      const qNum = (count ?? 0) + i + 1;
      const questionText = `[${topicName}] Sample question #${qNum}: which of the following statements is correct?`;
      const options = [
        { key: 'A', text: 'Option A for question ' + qNum },
        { key: 'B', text: 'Option B for question ' + qNum },
        { key: 'C', text: 'Option C for question ' + qNum },
        { key: 'D', text: 'Option D for question ' + qNum },
      ];

      const { error } = await supabaseAdmin.from('questions').insert({
        topic_id: topicId,
        question_text: questionText,
        question_type: 'mcq',
        difficulty: ['easy', 'medium', 'hard'][qNum % 3],
        options,
        correct_answer: 'A',
        marks: 1,
        created_by: setterId,
        content_hash: hashQuestionText(questionText),
        version: 1,
      });

      if (error) {
        console.error(`FAIL  question #${qNum} in ${topicName}:`, error.message);
      }
    }
    console.log(`OK    added ${toCreate} questions to "${topicName}"`);
  }

  console.log('\nDone.');
}

main()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error('Seed script crashed:', err);
    process.exit(1);
  });
