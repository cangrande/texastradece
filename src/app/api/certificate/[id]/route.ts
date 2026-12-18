import { db } from "@/lib/env";
import { currentUser, isAdmin, type User } from "@/lib/session";
import { ensureCertificateObject } from "@/lib/certificate";
import type { Enrollment } from "@/lib/progress";

export const dynamic = "force-dynamic";

const deny = (status: number, msg: string) => new Response(JSON.stringify({ ok: false, error: msg }), { status, headers: { "content-type": "application/json", "cache-control": "no-store" } });

/**
 * Private certificate delivery. The R2 bucket has no public access and no pre-signed URLs are issued:
 * the PDF streams through this handler only after the session user is checked against the enrollment owner.
 */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await currentUser();
  if (!user) return deny(403, "Sign in required.");
  const { id } = await params;
  const enr = await db().prepare("SELECT * FROM enrollments WHERE id = ?").bind(id).first<Enrollment>();
  if (!enr || (enr.user_id !== user.id && !isAdmin(user))) return deny(403, "Forbidden.");
  if (enr.status !== "completed" && enr.status !== "reported_to_tdlr") return deny(409, "Course not completed yet.");
  const owner = enr.user_id === user.id ? user : await db().prepare("SELECT * FROM users WHERE id = ?").bind(enr.user_id).first<User>();
  if (!owner) return deny(404, "Not found.");
  const { bytes, sample } = await ensureCertificateObject(enr, owner);
  return new Response(bytes as unknown as BodyInit, {
    headers: {
      "content-type": "application/pdf",
      "content-disposition": `inline; filename="${sample ? "SAMPLE-" : ""}certificate-${enr.certificate_number ?? enr.id}.pdf"`,
      "cache-control": "private, no-store",
      "x-certificate-mode": sample ? "sample" : "live",
    },
  });
}
