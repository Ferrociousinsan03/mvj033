export type UserRole =
  | 'super_admin'
  | 'institution_admin'
  | 'question_setter'
  | 'trustee'
  | 'exam_centre'
  | 'investigator';

export interface Profile {
  id: string;
  full_name: string;
  email: string;
  role: UserRole;
  institution_id: string | null;
  centre_code: string | null;
  is_active: boolean;
}

export const ROLE_LABELS: Record<UserRole, string> = {
  super_admin: 'Super Administrator',
  institution_admin: 'Institution Administrator',
  question_setter: 'Question Setter',
  trustee: 'Trustee',
  exam_centre: 'Examination Centre',
  investigator: 'Investigator',
};

export const ROLE_HOME_PATH: Record<UserRole, string> = {
  super_admin: '/dashboard/admin',
  institution_admin: '/dashboard/institution',
  question_setter: '/dashboard/setter',
  trustee: '/dashboard/trustee',
  exam_centre: '/dashboard/centre',
  investigator: '/dashboard/investigator',
};
