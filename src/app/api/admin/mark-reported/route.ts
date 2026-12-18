import { err, json, readJson } from "@/lib/http";
import { requireAdmin } from "@/lib/guard";
import { markReported } from "@/lib/admin";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const g = await requireAdmin(req);
  if ("res" in g) return g.res;
  const body = await readJson(req);
  const ids = Array.isArray(body?.enrollmentIds) ? (body.enrollmentIds as unknown[]).filter((x): x is string => typeof x === "string").slice(0, 500) : [];
  if (ids.length === 0) return err("Select at least one enrollment.");
  const reported = await markReported(ids);
  return json({ ok: true, reported });
}
