import { db, env, tdlrApproved, COURSE_TITLE, TOTAL_REQUIRED_SECONDS } from "./env";
import { randomFrom, uuid } from "./crypto";
import { audit, courseNumber } from "./enroll";
import { sendEmail } from "./email";
import { ensureCertificateObject } from "./certificate";
import type { User } from "./session";

export const HEARTBEAT_MAX_GAP_MS = 20_000; // elapsed since last heartbeat above this earns no credit
export const HEARTBEAT_CREDIT_CAP_S = 16; // max seconds credited by any single heartbeat
export const QUIZ_PASS_MIN_CORRECT = 2; // of 3

export type Enrollment = {
  id: string;
  user_id: string;
  tdlr_course_number: string;
  status: string;
  total_seconds_completed: number;
  current_lesson_id: string | null;
  completed_at: number | null;
  tdlr_reported_at: number | null;
  certificate_number: string | null;
  certificate_r2_key: string | null;
  last_heartbeat_at: number | null;
  created_at: number;
};

export type LessonMeta = { id: string; position: number; title: string; topic: string; required_seconds: number; review_status: string };
export type ProgressRow = {
  lesson_id: string;
  required_seconds: number;
  accumulated_seconds: number;
  quiz_passed: number;
  completed_at: number | null;
};

export function isReviewer(user: User): boolean {
  return user.role === "reviewer";
}

export async function lessonList(): Promise<LessonMeta[]> {
  const r = await db().prepare("SELECT id, position, title, topic, required_seconds, review_status FROM lessons ORDER BY position").all<LessonMeta>();
  return r.results;
}

export async function progressRows(enrollmentId: string): Promise<ProgressRow[]> {
  const r = await db()
    .prepare(
      `SELECT lp.lesson_id, lp.required_seconds, lp.accumulated_seconds, lp.quiz_passed, lp.completed_at
       FROM lesson_progress lp JOIN lessons l ON l.id = lp.lesson_id WHERE lp.enrollment_id = ? ORDER BY l.position`,
    )
    .bind(enrollmentId)
    .all<ProgressRow>();
  return r.results;
}

/** Lesson i is unlocked once lesson i-1 is complete (seat time met AND quiz passed). Reviewers see everything. */
export function unlockedIds(rows: ProgressRow[], reviewer: boolean): Set<string> {
  const out = new Set<string>();
  rows.forEach((r, i) => {
    if (reviewer || i === 0 || rows[i - 1].completed_at) out.add(r.lesson_id);
  });
  return out;
}

export async function enrollmentForUser(user: User, createForReviewer = true): Promise<Enrollment | null> {
  const d = db();
  const found = await d
    .prepare("SELECT * FROM enrollments WHERE user_id = ? ORDER BY created_at DESC LIMIT 1")
    .bind(user.id)
    .first<Enrollment>();
  if (found || !(isReviewer(user) && createForReviewer)) return found;
  // Reviewer accounts get an unpaid inspection enrollment so TDLR can evaluate every lesson.
  const id = uuid();
  const now = Date.now();
  const first = await d.prepare("SELECT id FROM lessons ORDER BY position LIMIT 1").first<{ id: string }>();
  await d.batch([
    d
      .prepare(
        "INSERT OR IGNORE INTO enrollments (id, user_id, tdlr_course_number, status, current_lesson_id, created_at) VALUES (?, ?, ?, 'in_progress', ?, ?)",
      )
      .bind(id, user.id, courseNumber(), first?.id ?? null, now),
    d
      .prepare(
        `INSERT OR IGNORE INTO lesson_progress (id, enrollment_id, lesson_id, required_seconds)
         SELECT lower(hex(randomblob(16))), e.id, l.id, l.required_seconds FROM lessons l, enrollments e
         WHERE e.user_id = ? AND e.tdlr_course_number = ?`,
      )
      .bind(user.id, courseNumber()),
  ]);
  return d.prepare("SELECT * FROM enrollments WHERE user_id = ? ORDER BY created_at DESC LIMIT 1").bind(user.id).first<Enrollment>();
}

export type HeartbeatResult = {
  ok: boolean;
  credited: number;
  reason?: string;
  accumulated: number;
  required: number;
  lessonTimeMet: boolean;
  totalSeconds: number;
};

/**
 * Server-side seat time. The client sends NO duration: credit is computed only from the server clock
 * and the enrollment-wide previous heartbeat, so it cannot exceed wall-clock time.
 *  - first beat / resume after a pause: starts the clock, no credit
 *  - elapsed > 20s since the last beat: rejected, no credit (clock jump, sleep, or forged gap), clock restarts
 *  - otherwise credit floor(elapsed) seconds, capped at 16s per heartbeat
 */
export async function recordHeartbeat(user: User, enrollment: Enrollment, lessonId: string, event: "beat" | "pause"): Promise<HeartbeatResult> {
  const d = db();
  const rows = await progressRows(enrollment.id);
  const row = rows.find((r) => r.lesson_id === lessonId);
  const base = { accumulated: row?.accumulated_seconds ?? 0, required: row?.required_seconds ?? 0, totalSeconds: enrollment.total_seconds_completed };
  const fail = (reason: string): HeartbeatResult => ({ ok: false, credited: 0, reason, lessonTimeMet: base.accumulated >= base.required, ...base });
  if (!row) return fail("unknown_lesson");
  if (enrollment.status !== "in_progress") return fail("enrollment_not_active");
  if (!unlockedIds(rows, isReviewer(user)).has(lessonId)) return fail("lesson_locked");
  if (row.accumulated_seconds >= row.required_seconds) return fail("lesson_time_already_met");

  const now = Date.now();
  const last = enrollment.last_heartbeat_at;
  let credited = 0;
  let newLast: number | null = now;
  let reason: string | undefined;

  if (last == null) {
    reason = "clock_started";
  } else {
    const elapsed = now - last;
    if (elapsed < 0 || elapsed > HEARTBEAT_MAX_GAP_MS) {
      reason = "gap_too_large_no_credit";
    } else {
      const whole = Math.floor(elapsed / 1000);
      credited = Math.min(whole, HEARTBEAT_CREDIT_CAP_S, row.required_seconds - row.accumulated_seconds);
      // keep the sub-second remainder when nothing was clipped; otherwise restart the clock at now
      newLast = credited === whole ? last + credited * 1000 : now;
    }
  }
  if (event === "pause") newLast = null;

  // Optimistic lock on the enrollment clock so parallel tabs cannot both claim the same interval.
  const claim = await d
    .prepare("UPDATE enrollments SET last_heartbeat_at = ?, current_lesson_id = ? WHERE id = ? AND last_heartbeat_at IS ?")
    .bind(newLast, lessonId, enrollment.id, last)
    .run();
  if (!claim.meta.changes) return fail("concurrent_heartbeat");

  let accumulated = row.accumulated_seconds;
  if (credited > 0) {
    await d.batch([
      d.prepare("UPDATE lesson_progress SET accumulated_seconds = accumulated_seconds + ?, last_heartbeat_at = ? WHERE enrollment_id = ? AND lesson_id = ?").bind(credited, now, enrollment.id, lessonId),
      d.prepare("UPDATE enrollments SET total_seconds_completed = (SELECT COALESCE(SUM(accumulated_seconds),0) FROM lesson_progress WHERE enrollment_id = ?) WHERE id = ?").bind(enrollment.id, enrollment.id),
    ]);
    accumulated += credited;
    await audit(enrollment.id, "heartbeat", { lessonId, credited, accumulated });
    await maybeCompleteLesson(user, enrollment.id, lessonId);
  } else if (reason) {
    await audit(enrollment.id, "heartbeat", { lessonId, credited: 0, reason });
  }
  const total = await d.prepare("SELECT total_seconds_completed AS t FROM enrollments WHERE id = ?").bind(enrollment.id).first<{ t: number }>();
  return {
    ok: reason !== "gap_too_large_no_credit",
    credited,
    reason,
    accumulated,
    required: row.required_seconds,
    lessonTimeMet: accumulated >= row.required_seconds,
    totalSeconds: total?.t ?? 0,
  };
}

/** A lesson completes only when full seat time is met AND its quiz is passed. No partial credit. */
export async function maybeCompleteLesson(user: User, enrollmentId: string, lessonId: string): Promise<void> {
  const d = db();
  const res = await d
    .prepare(
      `UPDATE lesson_progress SET completed_at = ?
       WHERE enrollment_id = ? AND lesson_id = ? AND completed_at IS NULL AND quiz_passed = 1 AND accumulated_seconds >= required_seconds`,
    )
    .bind(Date.now(), enrollmentId, lessonId)
    .run();
  if (!res.meta.changes) return;
  await audit(enrollmentId, "lesson_done", { lessonId });
  await finalizeIfDone(user, enrollmentId);
}

function certNumber(): string {
  return `TXCE-${new Date().getUTCFullYear()}-${randomFrom("ABCDEFGHJKLMNPQRSTUVWXYZ23456789", 6)}`;
}

export async function finalizeIfDone(user: User, enrollmentId: string): Promise<boolean> {
  if (isReviewer(user)) return false; // reviewer inspection runs never issue certificates
  const d = db();
  const rows = await progressRows(enrollmentId);
  const sum = rows.reduce((a, r) => a + r.accumulated_seconds, 0);
  const allDone = rows.length > 0 && rows.every((r) => r.completed_at && r.accumulated_seconds >= r.required_seconds && r.quiz_passed);
  if (!allDone || sum < TOTAL_REQUIRED_SECONDS) return false;
  const now = Date.now();
  const res = await d
    .prepare("UPDATE enrollments SET status = 'completed', completed_at = ?, certificate_number = ? WHERE id = ? AND status = 'in_progress'")
    .bind(now, certNumber(), enrollmentId)
    .run();
  if (!res.meta.changes) return false;
  const enr = await d.prepare("SELECT * FROM enrollments WHERE id = ?").bind(enrollmentId).first<Enrollment>();
  await audit(enrollmentId, "cert_issued", { certificateNumber: enr?.certificate_number, mode: tdlrApproved() ? "live" : "sample" });
  try {
    if (enr) await ensureCertificateObject(enr, user);
  } catch (e) {
    console.error("certificate generation deferred", e);
  }
  const link = `${env().SITE_URL}/api/certificate/${enrollmentId}`;
  const approved = tdlrApproved();
  await sendEmail(
    user.email,
    approved ? `Your ${COURSE_TITLE} certificate` : `Course complete (sample certificate only): ${COURSE_TITLE}`,
    approved
      ? `Hello ${user.legal_first_name},\n\nYou completed ${COURSE_TITLE}. Sign in and download your certificate here:\n${link}\n\nKeep a copy of the certificate for at least 1 year. TDLR may ask for it during an audit.\n\nTexasTradeCE`
      : `Hello ${user.legal_first_name},\n\nYou completed ${COURSE_TITLE}. TexasTradeCE is still Pending TDLR Approval, so only a watermarked SAMPLE preview is available and it is not valid for CE credit:\n${link}\n\nTexasTradeCE`,
  );
  return true;
}

// ---- quiz -----------------------------------------------------------------------------------

export type QuizQuestionPublic = { id: string; position: number; prompt: string; options: string[] };

export async function quizQuestions(lessonId: string): Promise<QuizQuestionPublic[]> {
  const r = await db()
    .prepare("SELECT id, position, prompt, options_json FROM quiz_questions WHERE lesson_id = ? ORDER BY position")
    .bind(lessonId)
    .all<{ id: string; position: number; prompt: string; options_json: string }>();
  return r.results.map((q) => ({ id: q.id, position: q.position, prompt: q.prompt, options: JSON.parse(q.options_json) as string[] }));
}

export async function gradeQuiz(user: User, enrollment: Enrollment, lessonId: string, answers: unknown) {
  const d = db();
  const rows = await progressRows(enrollment.id);
  const row = rows.find((r) => r.lesson_id === lessonId);
  if (!row) return { error: "Unknown lesson.", status: 404 };
  if (!unlockedIds(rows, isReviewer(user)).has(lessonId)) return { error: "Lesson is locked.", status: 403 };
  if (!isReviewer(user) && row.accumulated_seconds < row.required_seconds) {
    return { error: "Finish the required lesson time before taking the quiz.", status: 403 };
  }
  const qs = await d
    .prepare("SELECT id, correct_index, explanation FROM quiz_questions WHERE lesson_id = ? ORDER BY position")
    .bind(lessonId)
    .all<{ id: string; correct_index: number; explanation: string }>();
  if (!Array.isArray(answers) || answers.length !== qs.results.length) return { error: "Answer every question.", status: 400 };
  let correct = 0;
  const marks = qs.results.map((q, i) => {
    const ok = answers[i] === q.correct_index;
    if (ok) correct++;
    return ok;
  });
  const passed = correct >= QUIZ_PASS_MIN_CORRECT;
  // Explanations (which reveal answers) are only shown once the quiz is passed.
  const results = qs.results.map((q, i) => ({ questionId: q.id, correct: marks[i], explanation: passed ? q.explanation : null }));
  if (passed) {
    await d.prepare("UPDATE lesson_progress SET quiz_passed = 1 WHERE enrollment_id = ? AND lesson_id = ?").bind(enrollment.id, lessonId).run();
    await maybeCompleteLesson(user, enrollment.id, lessonId);
  }
  return { correct, total: qs.results.length, passed, results, status: 200 };
}
