export type Role = 'admin' | 'instructor';
export type Profile = { id: string; full_name: string; avatar_url: string | null };
export type Actor = Profile & { roles: Role[] };
export type Category = { id: string; name: string; slug: string };
export type Course = {
  id: string;
  slug: string;
  status: 'draft' | 'published' | 'archived';
  price: number;
  access_days: number | null;
  published_version_id: string | null;
};
export type Version = {
  id: string;
  course_id: string;
  title: string;
  subtitle: string;
  description: string;
  category_id: string | null;
  level: string;
  outcomes: string[];
  requirements: string;
  cover_url: string | null;
  status: 'draft' | 'submitted' | 'published' | 'retired';
  review_note: string | null;
};
export type Lesson = {
  id: string;
  module_id: string;
  title: string;
  kind: 'video' | 'reading';
  position: number;
  duration_seconds: number;
};
export type Module = {
  id: string;
  version_id: string;
  title: string;
  position: number;
  lessons: Lesson[];
};
export type CatalogCourse = Course & {
  version: Version;
  category: Category | null;
  instructors: Profile[];
  lesson_count: number;
  duration: number;
  demo?: boolean;
};
export type Enrollment = {
  id: string;
  user_id: string;
  course_id: string;
  version_id: string;
  expires_at: string | null;
  revoked_at: string | null;
  started_at: string;
};
export type Progress = {
  lesson_id: string;
  completed_at: string | null;
  last_position: number;
  watched_seconds: number;
};
export type Order = {
  id: string;
  user_id: string;
  course_id: string;
  version_id: string;
  amount: number;
  course_title: string;
  status: string;
  partner_reference: string;
  provider_reference: string | null;
  qr_content: string | null;
  expires_at: string;
  paid_at: string | null;
  created_at: string;
  access_days: number | null;
};
export type Certificate = {
  id: string;
  code: string;
  learner_name: string;
  course_title: string;
  reviewer_name: string;
  issued_at: string;
  enrollment_id: string;
};
export type Asset = {
  id: string;
  course_id: string;
  owner_id: string;
  object_key: string;
  bucket_kind: 'public' | 'private';
  kind: 'video' | 'attachment' | 'cover';
  filename: string;
  content_type: string;
  size_bytes: number;
  duration_seconds: number | null;
  status: string;
  upload_id: string | null;
};
