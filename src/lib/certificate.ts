import { PDFDocument, StandardFonts, rgb, degrees } from "pdf-lib";
import { db, env, tdlrApproved, COURSE_TITLE } from "./env";
import type { Enrollment } from "./progress";
import type { User } from "./session";

/** pdf-lib standard fonts only support WinAnsi; replace anything else. */
function ascii(s: string): string {
  return s.replace(/[^\x20-\x7E]/g, "?");
}

export async function buildCertificatePdf(enr: Enrollment, user: User, sample: boolean): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  const page = pdf.addPage([792, 612]); // US Letter landscape
  const serif = await pdf.embedFont(StandardFonts.TimesRoman);
  const serifBold = await pdf.embedFont(StandardFonts.TimesRomanBold);
  const sans = await pdf.embedFont(StandardFonts.Helvetica);
  const { width, height } = page.getSize();
  const ink = rgb(0.1, 0.12, 0.2);

  const center = (text: string, y: number, size: number, font = serif, color = ink) => {
    const t = ascii(text);
    page.drawText(t, { x: (width - font.widthOfTextAtSize(t, size)) / 2, y, size, font, color });
  };

  page.drawRectangle({ x: 24, y: 24, width: width - 48, height: height - 48, borderColor: rgb(0.1, 0.25, 0.5), borderWidth: 3 });
  center("TexasTradeCE", height - 72, 16, sans, rgb(0.1, 0.25, 0.5));
  center("Certificate of Completion", height - 118, 34, serifBold);
  center("Continuing Education for Texas Electricians", height - 144, 14, serif);
  center("This certifies that", height - 190, 13);
  center(`${user.legal_first_name} ${user.legal_last_name}`, height - 228, 30, serifBold);
  center(`TDLR ${user.tdlr_license_type} license no. ${user.tdlr_license_number}`, height - 252, 13);
  center("has completed 4.0 hours of continuing education", height - 286, 13);
  center(COURSE_TITLE, height - 312, 18, serifBold);

  const done = new Date(enr.completed_at ?? Date.now()).toISOString().slice(0, 10);
  const e = env();
  const lines = [
    `Completion date: ${done}     CE hours: 4.0 (200 minutes of instruction)`,
    `TDLR course number: ${enr.tdlr_course_number}     TDLR provider number: ${e.TDLR_PROVIDER_NUMBER}`,
    `Certificate number: ${enr.certificate_number ?? "pending"}`,
  ];
  lines.forEach((l, i) => center(l, height - 352 - i * 18, 11, sans));

  center("Retain a copy of this certificate for at least 1 year. TDLR may request it during an audit.", 78, 11, sans, rgb(0.3, 0.1, 0.1));
  center("Provider: Tyrant Inc. dba TexasTradeCE  |  support@texastradece.com", 58, 9, sans, rgb(0.4, 0.4, 0.4));

  if (sample) {
    page.drawRectangle({ x: 24, y: height - 40, width: width - 48, height: 16, color: rgb(0.8, 0.1, 0.1) });
    center("SAMPLE - NOT VALID FOR TDLR CONTINUING EDUCATION CREDIT - PENDING TDLR APPROVAL", height - 36, 9, sans, rgb(1, 1, 1));
    for (const [x, y] of [
      [150, 120],
      [330, 230],
      [200, 330],
    ]) {
      page.drawText("SAMPLE", { x, y, size: 130, font: serifBold, color: rgb(0.85, 0.1, 0.1), opacity: 0.22, rotate: degrees(30) });
    }
  }
  return pdf.save();
}

/** Real certificates only exist once NEXT_PUBLIC_TDLR_STATUS === 'approved'; otherwise a watermarked sample. */
export function certificateKey(enrollmentId: string): { key: string; sample: boolean } {
  const sample = !tdlrApproved();
  return { key: sample ? `samples/${enrollmentId}.pdf` : `certificates/${enrollmentId}.pdf`, sample };
}

export async function ensureCertificateObject(enr: Enrollment, user: User): Promise<{ bytes: Uint8Array; sample: boolean }> {
  const bucket = env().CERTIFICATES_BUCKET;
  const { key, sample } = certificateKey(enr.id);
  const existing = await bucket.get(key);
  if (existing) return { bytes: new Uint8Array(await existing.arrayBuffer()), sample };
  const bytes = await buildCertificatePdf(enr, user, sample);
  await bucket.put(key, bytes, { httpMetadata: { contentType: "application/pdf" } });
  if (!sample) {
    await db().prepare("UPDATE enrollments SET certificate_r2_key = ? WHERE id = ?").bind(key, enr.id).run();
  }
  return { bytes, sample };
}
