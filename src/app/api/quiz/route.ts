import { err, json, readJson, str } from "@/lib/http";
import { requireUser } from "@/lib/guard";
import { enrollmentForUser, gradeQuiz, isReviewer, progressRows, quizQuestions, unlockedIds } from "@/lib/progress";
import { DRAFT_LABEL } from "@/lib/env";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const g = await requireUser(req);
  if ("res" in g) return g.res;
  const lessonId = str(new URL(req.url).searchParams.get("lessonId"), 10);
  const enr = await enrollmentForUser(g.user);
  if (!enr) return err("No enrollment found.", 404);
  const rows = await progressRows(enr.id);
  const row = rows.find((r) => r.lesson_id === lessonId);
  if (!row || !unlockedIds(rows, isReviewer(g.user)).has(lessonId)) return err("Lesson is locked.", 403);
  if (!isReviewer(g.user) && row.accumulated_seconds < row.required_seconds) {
    return err("Finish the required lesson time before taking the quiz.", 403, { code: "time_not_met" });
  }
  return json({ ok: true, reviewStatus: DRAFT_LABEL, questions: await quizQuestions(lessonId) });
}

export async function POST(req: Request) {
  const g = await requireUser(req);
  if ("res" in g) return g.res;
  const body = await readJson(req);
  const lessonId = str(body?.lessonId, 10);
  const enr = await enrollmentForUser(g.user);
  if (!enr) return err("No enrollment found.", 404);
  const r = await gradeQuiz(g.user, enr, lessonId, body?.answers);
  if ("error" in r) return err(r.error as string, r.status);
  return json({ ok: true, ...r });
}
