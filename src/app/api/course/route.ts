import { err, json } from "@/lib/http";
import { loadCourseState } from "@/lib/course";
import { requireUser } from "@/lib/guard";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const g = await requireUser(req);
  if ("res" in g) return g.res;
  const state = await loadCourseState(g.user);
  if (!state) return err("No enrollment found.", 404);
  return json({ ok: true, state });
}
