import { err, json, readJson, str } from "@/lib/http";
import { requireUser } from "@/lib/guard";
import { enrollmentForUser, recordHeartbeat } from "@/lib/progress";

export const dynamic = "force-dynamic";

// The body carries only the lesson id and an event type. Any client-supplied duration is ignored.
export async function POST(req: Request) {
  const g = await requireUser(req);
  if ("res" in g) return g.res;
  const body = await readJson(req);
  const lessonId = str(body?.lessonId, 10);
  const event = body?.event === "pause" ? "pause" : "beat";
  if (!lessonId) return err("lessonId required.");
  const enr = await enrollmentForUser(g.user);
  if (!enr) return err("No enrollment found.", 404);
  const result = await recordHeartbeat(g.user, enr, lessonId, event);
  return json(result, result.ok ? 200 : 409);
}
