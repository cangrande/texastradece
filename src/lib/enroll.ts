import { db, env } from "./env";
import { uuid } from "./crypto";
import type { User } from "./session";

export const LICENSE_TYPES = [
  "Master Electrician",
  "Journeyman Electrician",
  "Residential Wireman",
  "Maintenance Electrician",
  "Master Sign Electrician",
  "Journeyman Sign Electrician",
  "Electrical Contractor",
] as const;

export type Student = {
  email: string;
  first: string;
  last: string;
  license: string;
  licenseType: string;
  licenseExp: string;
  phone: string;
};

export function normalizeLicense(v: string): string {
  return v.toUpperCase().replace(/[^A-Z0-9]/g, "");
}

const EMAIL_RE = /^[^\s@]{1,64}@[^\s@]{1,190}\.[^\s@]{2,}$/;
export function validEmail(v: string): boolean {
  return EMAIL_RE.test(v) && v.length <= 254;
}

/** Validates and normalises student fields. Returns an error string or the clean student. */
export function parseStudent(input: Record<string, unknown>): { error: string } | { student: Student } {
  const s = (k: string, max = 120) => (typeof input[k] === "string" ? (input[k] as string).trim().slice(0, max) : "");
  const email = s("email", 254).toLowerCase();
  const first = s("first", 60);
  const last = s("last", 60);
  const license = normalizeLicense(s("license", 40));
  const licenseType = s("licenseType", 60);
  const licenseExp = s("licenseExp", 10);
  const phone = s("phone", 30);
  if (!validEmail(email)) return { error: "Enter a valid email address." };
  if (!first || !last) return { error: "Enter your legal first and last name exactly as on your TDLR license." };
  if (license.length < 3) return { error: "Enter your TDLR license number." };
  if (!(LICENSE_TYPES as readonly string[]).includes(licenseType)) return { error: "Choose your license type." };
  if (licenseExp && !/^\d{4}-\d{2}-\d{2}$/.test(licenseExp)) return { error: "License expiration must be a date." };
  if (phone && !/^[0-9+()\-.\s]{7,30}$/.test(phone)) return { error: "Enter a valid phone number or leave it blank." };
  return { student: { email, first, last, license, licenseType, licenseExp, phone } };
}

export function courseNumber(): string {
  return env().TDLR_COURSE_NUMBER || "PENDING-ASSIGNMENT";
}

/** TDLR no-repeat rule: has any student with this license number already got this course number? */
export async function findDuplicateEnrollment(license: string): Promise<{ id: string } | null> {
  return db()
    .prepare(
      `SELECT e.id FROM enrollments e JOIN users u ON u.id = e.user_id
       WHERE u.tdlr_license_number = ? AND u.role = 'student' AND e.tdlr_course_number = ? LIMIT 1`,
    )
    .bind(normalizeLicense(license), courseNumber())
    .first<{ id: string }>();
}

export async function findUserByEmail(email: string): Promise<User | null> {
  return db().prepare("SELECT * FROM users WHERE email = ?").bind(email.toLowerCase()).first<User>();
}

/** Returns an error message if this email already belongs to a different license holder. */
export async function emailLicenseConflict(s: Student): Promise<string | null> {
  const existing = await findUserByEmail(s.email);
  if (existing && existing.tdlr_license_number !== s.license) {
    return "That email is already registered to a different license number. Contact support@texastradece.com.";
  }
  return null;
}

export async function upsertStudent(s: Student): Promise<User> {
  await db()
    .prepare(
      `INSERT INTO users (id, email, legal_first_name, legal_last_name, tdlr_license_number, tdlr_license_type, license_expiration_date, phone, role, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'student', ?) ON CONFLICT(email) DO NOTHING`,
    )
    .bind(uuid(), s.email, s.first, s.last, s.license, s.licenseType, s.licenseExp || null, s.phone || null, Date.now())
    .run();
  const u = await findUserByEmail(s.email);
  if (!u) throw new Error("user upsert failed");
  return u;
}

/** Creates the enrollment plus one lesson_progress row per lesson. Throws on UNIQUE violations. */
export async function provisionEnrollment(opts: {
  userId: string;
  stripeSessionId?: string | null;
  voucher?: string | null;
  meta?: Record<string, unknown>;
}): Promise<string> {
  const id = uuid();
  const now = Date.now();
  const d = db();
  const first = await d.prepare("SELECT id FROM lessons ORDER BY position LIMIT 1").first<{ id: string }>();
  await d.batch([
    d
      .prepare(
        `INSERT INTO enrollments (id, user_id, tdlr_course_number, stripe_session_id, voucher_code_used, status, current_lesson_id, created_at)
         VALUES (?, ?, ?, ?, ?, 'in_progress', ?, ?)`,
      )
      .bind(id, opts.userId, courseNumber(), opts.stripeSessionId ?? null, opts.voucher ?? null, first?.id ?? null, now),
    d
      .prepare(
        `INSERT INTO lesson_progress (id, enrollment_id, lesson_id, required_seconds)
         SELECT lower(hex(randomblob(16))), ?, id, required_seconds FROM lessons`,
      )
      .bind(id),
    d
      .prepare("INSERT INTO audit_logs (id, enrollment_id, event_type, metadata_json, created_at) VALUES (?, ?, 'enrolled', ?, ?)")
      .bind(uuid(), id, JSON.stringify(opts.meta ?? {}), now),
  ]);
  return id;
}

export async function audit(enrollmentId: string | null, type: string, meta: Record<string, unknown> = {}): Promise<void> {
  await db()
    .prepare("INSERT INTO audit_logs (id, enrollment_id, event_type, metadata_json, created_at) VALUES (?, ?, ?, ?, ?)")
    .bind(uuid(), enrollmentId, type, JSON.stringify(meta), Date.now())
    .run();
}
