import { db } from "@/lib/env";
import { err, json } from "@/lib/http";
import { requireUser } from "@/lib/guard";
import { enrollmentForUser, isReviewer, progressRows, unlockedIds } from "@/lib/progress";

export const dynamic = "force-dynamic";

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const g = await requireUser(req);
  if ("res" in g) return g.res;
  const { id } = await params;
  const enr = await enrollmentForUser(g.user);
  if (!enr) return err("No enrollment found.", 404);
  const rows = await progressRows(enr.id);
  if (!unlockedIds(rows, isReviewer(g.user)).has(id)) return err("Lesson is locked.", 403);
  const lesson = await db().prepare("SELECT id, title, topic, body_markdown, review_status FROM lessons WHERE id = ?").bind(id).first();
  if (!lesson) return err("Unknown lesson.", 404);
  return json({ ok: true, lesson });
}
