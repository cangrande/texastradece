import { db, env, COURSE_TITLE } from "./env";
import { audit } from "./enroll";
import { sendEmail } from "./email";

export type CompletionRow = {
  enrollment_id: string;
  email: string;
  legal_first_name: string;
  legal_last_name: string;
  tdlr_license_number: string;
  tdlr_license_type: string;
  tdlr_course_number: string;
  completed_at: number;
  certificate_number: string;
  status: string;
  tdlr_reported_at: number | null;
};

export async function completions(includeReported: boolean): Promise<CompletionRow[]> {
  const r = await db()
    .prepare(
      `SELECT e.id AS enrollment_id, u.email, u.legal_first_name, u.legal_last_name, u.tdlr_license_number, u.tdlr_license_type,
              e.tdlr_course_number, e.completed_at, e.certificate_number, e.status, e.tdlr_reported_at
       FROM enrollments e JOIN users u ON u.id = e.user_id
       WHERE e.status IN ('completed'${includeReported ? ", 'reported_to_tdlr'" : ""}) AND u.role = 'student'
       ORDER BY e.completed_at`,
    )
    .all<CompletionRow>();
  return r.results;
}

/** Spreadsheet formula injection guard plus RFC 4180 quoting. */
export function csvCell(v: unknown): string {
  let s = v == null ? "" : String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

// NOTE: column layout is a working format. Confirm TDLR's required reporting layout before the first filing.
export const CSV_HEADER = ["Provider Number", "Course Number", "License Number", "License Type", "Last Name", "First Name", "Email", "Completion Date", "CE Hours", "Certificate Number"];

export async function tdlrCsv(_d: D1Database, includeReported: boolean): Promise<string> {
  const rows = await completions(includeReported);
  const provider = env().TDLR_PROVIDER_NUMBER;
  const lines = [CSV_HEADER.join(",")];
  for (const r of rows) {
    lines.push(
      [provider, r.tdlr_course_number, r.tdlr_license_number, r.tdlr_license_type, r.legal_last_name, r.legal_first_name, r.email, new Date(r.completed_at).toISOString().slice(0, 10), "4.0", r.certificate_number]
        .map(csvCell)
        .join(","),
    );
  }
  return lines.join("\r\n") + "\r\n";
}

export async function markReported(ids: string[]): Promise<number> {
  const d = db();
  let n = 0;
  const now = Date.now();
  for (const id of ids) {
    const res = await d.prepare("UPDATE enrollments SET status = 'reported_to_tdlr', tdlr_reported_at = ? WHERE id = ? AND status = 'completed'").bind(now, id).run();
    if (!res.meta.changes) continue;
    n++;
    await audit(id, "tdlr_reported", { at: now });
    const u = await d.prepare("SELECT u.email, u.legal_first_name, e.certificate_number FROM enrollments e JOIN users u ON u.id = e.user_id WHERE e.id = ?").bind(id).first<{ email: string; legal_first_name: string; certificate_number: string }>();
    if (u) {
      await sendEmail(
        u.email,
        `Your completion was reported to TDLR (${u.certificate_number})`,
        `Hello ${u.legal_first_name},\n\nWe reported your completion of ${COURSE_TITLE} to TDLR. Certificate number: ${u.certificate_number}.\n\nKeep a copy of your certificate for at least 1 year.\n\nTexasTradeCE`,
      );
    }
  }
  if (n > 0) {
    await sendEmail(env().ADMIN_EMAIL, `TDLR reporting recorded: ${n} completion(s)`, `${n} completion(s) were marked reported to TDLR at ${new Date(now).toISOString()}.`);
  }
  return n;
}
