import { enrollmentForUser, isReviewer, lessonList, progressRows, unlockedIds } from "./progress";
import type { User } from "./session";

export type LessonState = {
  id: string;
  position: number;
  title: string;
  topic: string;
  requiredSeconds: number;
  accumulatedSeconds: number;
  timeMet: boolean;
  quizPassed: boolean;
  completed: boolean;
  unlocked: boolean;
  reviewStatus: string;
};

export type CourseState = {
  enrollmentId: string;
  status: string;
  reviewer: boolean;
  totalSeconds: number;
  requiredTotal: number;
  currentLessonId: string | null;
  certificateNumber: string | null;
  lessons: LessonState[];
};

export async function loadCourseState(user: User): Promise<CourseState | null> {
  const enr = await enrollmentForUser(user);
  if (!enr) return null;
  const [lessons, rows] = await Promise.all([lessonList(), progressRows(enr.id)]);
  const reviewer = isReviewer(user);
  const unlocked = unlockedIds(rows, reviewer);
  const byId = new Map(rows.map((r) => [r.lesson_id, r]));
  const states: LessonState[] = lessons.map((l) => {
    const r = byId.get(l.id);
    return {
      id: l.id,
      position: l.position,
      title: l.title,
      topic: l.topic,
      requiredSeconds: l.required_seconds,
      accumulatedSeconds: r?.accumulated_seconds ?? 0,
      timeMet: (r?.accumulated_seconds ?? 0) >= l.required_seconds,
      quizPassed: !!r?.quiz_passed,
      completed: !!r?.completed_at,
      unlocked: unlocked.has(l.id),
      reviewStatus: l.review_status,
    };
  });
  return {
    enrollmentId: enr.id,
    status: enr.status,
    reviewer,
    totalSeconds: rows.reduce((a, r) => a + r.accumulated_seconds, 0),
    requiredTotal: rows.reduce((a, r) => a + r.required_seconds, 0),
    currentLessonId: enr.current_lesson_id,
    certificateNumber: enr.certificate_number,
    lessons: states,
  };
}
