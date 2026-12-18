import { json } from "@/lib/http";
import { clearCookieHeader } from "@/lib/session";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  return json({ ok: true }, 200, { "set-cookie": clearCookieHeader(new URL(req.url).protocol === "https:") });
}
