export type UserRole =
  | 'super_admin'
  | 'institution_admin'
  | 'question_setter'
  | 'trustee'
  | 'exam_centre'
  | 'investigator';

export const ALL_ROLES: UserRole[] = [
  'super_admin',
  'institution_admin',
  'question_setter',
  'trustee',
  'exam_centre',
  'investigator',
];

export interface Profile {
  id: string;
  full_name: string;
  email: string;
  role: UserRole;
  institution_id: string | null;
  centre_code: string | null;
  is_active: boolean;
}
