import { upsertLayout, type LayoutRow } from '@/db/local';
import type { CoursePosition } from '@/domain/coursePosition';
import { shapeResearch, type CourseResearch } from '@/domain/courseResearch';
import { supabase } from '@/lib/supabase';

export type CourseKind = 'name' | 'holes' | 'location' | 'duplicate' | 'other';

export const CORRECTION_KINDS: { value: CourseKind; label: string }[] = [
  { value: 'name', label: 'Wrong name' },
  { value: 'holes', label: 'Wrong holes or pars' },
  { value: 'location', label: 'Wrong location' },
  { value: 'duplicate', label: 'Duplicate' },
  { value: 'other', label: 'Something else' },
];

function toLayout(r: any): LayoutRow {
  return {
    layout_id: r.layout_id,
    course_id: r.course_id,
    course_name: r.course_name,
    area: r.area,
    hole_count: r.hole_count,
    pars: r.pars ?? [],
    verified: r.verified === true,
  };
}

export type SearchResult = { layouts: LayoutRow[] } | { error: string };

/** Online course search. Needs 2+ characters; the server returns at most 25 layouts. */
export async function searchCourses(q: string): Promise<SearchResult> {
  const { data, error } = await supabase.rpc('search_courses', { q });
  if (error) return { error: error.message };
  return { layouts: (data as any[]).map(toLayout) };
}

/** Creates a course with one par per hole. Returns the cached layout, or an error message to show. */
export async function addCourse(
  name: string, area: string, pars: number[], where?: { position: CoursePosition; exact: boolean } | null,
): Promise<LayoutRow | string> {
  // A position is optional. `exact` is the player's choice to show the exact spot on the public map; without it only a
  // position rounded to about 1 km is kept (migration 0036).
  const { data, error } = await supabase.rpc('add_course', {
    p_name: name, p_area: area, p_pars: pars,
    ...(where ? { p_lat: where.position.lat, p_lng: where.position.lng, p_exact: where.exact } : {}),
  });
  if (error) return error.message;
  const row = Array.isArray(data) ? data[0] : data;
  const layout: LayoutRow = {
    layout_id: row.layout_id,
    course_id: row.course_id,
    course_name: name.trim(),
    area: area.trim() || null,
    hole_count: pars.length,
    pars,
    verified: false,
  };
  await upsertLayout(layout);
  return layout;
}

export async function reportCourseIssue(courseId: string, kind: CourseKind, note: string): Promise<string | null> {
  const { error } = await supabase.rpc('report_course_issue', { p_course_id: courseId, p_kind: kind, p_note: note });
  return error?.message ?? null;
}

/** Suggests pars to a course (suggest_layout). The answer is 'ok', 'verified', 'already_verified' or 'not_found'. */
export async function suggestLayout(layoutId: string, pars: number[]) {
  const { data, error } = await supabase.rpc('suggest_layout', { p_layout_id: layoutId, p_pars: pars });
  return { result: typeof data === 'string' ? data : null, error };
}

export type SimilarCourse = LayoutRow & { similarity: number };

/** Courses whose name is close to `name` (and, ranked higher, in the same area), for "is it one of these?". */
export async function similarCourses(name: string, area: string): Promise<SimilarCourse[]> {
  const { data, error } = await supabase.rpc('similar_courses', { p_name: name.trim(), p_area: area.trim() || null });
  if (error || !Array.isArray(data)) return [];
  return data.map((r: any) => ({ ...toLayout(r), similarity: Number(r.similarity) || 0 }));
}

/** What the course research found for a course (website, map, listed pars), or null when nothing or when offline. Public data. */
export async function fetchCourseResearch(courseId: string): Promise<CourseResearch | null> {
  const { data, error } = await supabase.from('course_research').select('kind,url,pars,source_urls').eq('course_id', courseId);
  if (error) return null;
  return shapeResearch(data);
}
