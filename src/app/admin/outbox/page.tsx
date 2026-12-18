import { notFound, redirect } from "next/navigation";
import { currentUser, isAdmin } from "@/lib/session";
import { db } from "@/lib/env";

export const dynamic = "force-dynamic";
export const metadata = { title: "Outbox | TexasTradeCE", robots: { index: false } };

export default async function Outbox() {
  const user = await currentUser();
  if (!user) redirect("/login?next=/admin/outbox");
  if (!isAdmin(user)) notFound();
  const r = await db().prepare("SELECT id, to_email, subject, body_text, created_at FROM dev_outbox ORDER BY created_at DESC LIMIT 200").all<{ id: string; to_email: string; subject: string; body_text: string; created_at: number }>();
  return (
    <>
      <h1>Email outbox (console mode)</h1>
      <p className="muted">Everything the app would have emailed. Not used when EMAIL_MODE=resend.</p>
      {r.results.map((m) => (
        <div className="card" key={m.id}>
          <strong>{m.subject}</strong>
          <div className="muted">To {m.to_email} at {new Date(m.created_at).toISOString()}</div>
          <pre className="mail">{m.body_text}</pre>
        </div>
      ))}
      {r.results.length === 0 && <p>No messages.</p>}
    </>
  );
}
