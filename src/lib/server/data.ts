import 'server-only';
import { db, must, maybe } from './supabase';
import { configured } from './config';
import { demoCategories, demoCourses, demoModules } from '../demo';
import type {
  CatalogCourse,
  Course,
  Version,
  Category,
  Module,
  Lesson,
  Enrollment,
  Profile,
  Progress,
  Actor,
  Certificate,
} from '../types';
export async function categories(): Promise<Category[]> {
  if (!configured()) return demoCategories;
  return must(await db().from('categories').select('*').order('name'));
}
export async function modulesFor(versionId: string): Promise<Module[]> {
  if (!configured()) return demoModules(versionId);
  const modules = must(
    await db().from('modules').select('*').eq('version_id', versionId).order('position'),
  );
  if (!modules.length) return [];
  const lessons: Lesson[] = must(
    await db()
      .from('lessons')
      .select('*')
      .in(
        'module_id',
        modules.map((m) => m.id),
      )
      .order('position'),
  );
  return modules.map((m) => ({ ...m, lessons: lessons.filter((l) => l.module_id === m.id) }));
}
export async function hydrate(course: Course, version?: Version): Promise<CatalogCourse> {
  const v: Version =
    version ||
    must(
      await db()
        .from('course_versions')
        .select('*')
        .eq('id', course.published_version_id!)
        .single(),
    );
  const [cats, modules, assignments] = await Promise.all([
    categories(),
    modulesFor(v.id),
    db().from('course_instructors').select('user_id').eq('course_id', course.id),
  ]);
  const ids = must(assignments).map((r) => r.user_id);
  const instructors: Profile[] = ids.length
    ? must(await db().from('profiles').select('id,full_name,avatar_url').in('id', ids))
    : [];
  const lessons = modules.flatMap((m) => m.lessons);
  return {
    ...course,
    version: v,
    category: cats.find((c) => c.id === v.category_id) || null,
    instructors,
    lesson_count: lessons.length,
    duration: lessons.reduce((n, l) => n + Number(l.duration_seconds), 0),
  };
}
export async function catalog(): Promise<CatalogCourse[]> {
  if (!configured()) return demoCourses;
  const rows: Course[] = must(
    await db()
      .from('courses')
      .select('*')
      .eq('status', 'published')
      .not('published_version_id', 'is', null)
      .order('created_at', { ascending: false }),
  );
  return Promise.all(rows.map((row) => hydrate(row)));
}
export async function courseBySlug(slug: string): Promise<CatalogCourse | null> {
  if (!configured()) return demoCourses.find((c) => c.slug === slug) || null;
  const row = maybe(
    await db()
      .from('courses')
      .select('*')
      .eq('slug', slug)
      .in('status', ['published', 'archived'])
      .maybeSingle(),
  );
  if (!row?.published_version_id) return null;
  return hydrate(row);
}
export async function enrollmentFor(userId: string, courseId: string): Promise<Enrollment | null> {
  return maybe(
    await db()
      .from('enrollments')
      .select('*')
      .eq('user_id', userId)
      .eq('course_id', courseId)
      .maybeSingle(),
  );
}
export async function progressFor(userId: string, lessonIds: string[]): Promise<Progress[]> {
  return lessonIds.length
    ? must(
        await db()
          .from('lesson_progress')
          .select('lesson_id,completed_at,last_position,watched_seconds')
          .eq('user_id', userId)
          .in('lesson_id', lessonIds),
      )
    : [];
}
export async function editableCourses(actor: Actor) {
  let query = db().from('courses').select('*').order('created_at', { ascending: false });
  if (!actor.roles.includes('admin')) {
    const assignments = must(
      await db().from('course_instructors').select('course_id').eq('user_id', actor.id),
    );
    if (!assignments.length) return [];
    query = query.in(
      'id',
      assignments.map((a) => a.course_id),
    );
  }
  const rows: Course[] = must(await query);
  return Promise.all(
    rows.map(async (c) => {
      const versions: Version[] = must(
        await db()
          .from('course_versions')
          .select('*')
          .eq('course_id', c.id)
          .order('created_at', { ascending: false }),
      );
      return { ...c, versions };
    }),
  );
}
export async function certificateByCode(code: string): Promise<Certificate | null> {
  if (
    !configured() ||
    !/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(code)
  )
    return null;
  return maybe(await db().from('certificates').select('*').eq('code', code).maybeSingle());
}
