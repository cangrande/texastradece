import { db } from "@/lib/env";
import { requireAdmin } from "@/lib/guard";
import { err } from "@/lib/http";
import { tdlrCsv } from "@/lib/admin";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const g = await requireAdmin(req);
  if ("res" in g) return g.res;
  const all = new URL(req.url).searchParams.get("all") === "1";
  const csv = await tdlrCsv(db(), all);
  if (csv === null) return err("Export failed.", 500);
  return new Response(csv, {
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": `attachment; filename="tdlr-completions-${new Date().toISOString().slice(0, 10)}.csv"`,
      "cache-control": "no-store",
    },
  });
}
