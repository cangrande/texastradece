import { db, env } from "./env";
import { uuid } from "./crypto";

export async function sendEmail(to: string, subject: string, text: string): Promise<void> {
  const e = env();
  if (e.EMAIL_MODE === "resend") {
    if (!e.RESEND_API_KEY) throw new Error("RESEND_API_KEY is not configured");
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { authorization: `Bearer ${e.RESEND_API_KEY}`, "content-type": "application/json" },
      body: JSON.stringify({ from: e.MAIL_FROM, to: [to], reply_to: e.MAIL_REPLY_TO, subject, text }),
    });
    if (!res.ok) throw new Error(`Resend error ${res.status}`);
    return;
  }
  // console mode: write to D1 dev_outbox (viewable at /admin/outbox) and to the worker log.
  await db()
    .prepare("INSERT INTO dev_outbox (id, to_email, subject, body_text, created_at) VALUES (?, ?, ?, ?, ?)")
    .bind(uuid(), to, subject, text, Date.now())
    .run();
  console.log(`[email:console] to=${to} subject=${subject}\n${text}`);
}
