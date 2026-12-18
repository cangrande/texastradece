import { notFound } from "next/navigation";
import { currentUser, isAdmin } from "@/lib/session";
import { completions } from "@/lib/admin";
import { AdminTable } from "@/components/AdminTable";
import { redirect } from "next/navigation";

export const dynamic = "force-dynamic";
export const metadata = { title: "Admin | TexasTradeCE", robots: { index: false } };

export default async function Admin() {
  const user = await currentUser();
  if (!user) redirect("/login?next=/admin");
  if (!isAdmin(user)) notFound();
  const rows = (await completions(true)).map((r) => ({
    enrollment_id: r.enrollment_id,
    email: r.email,
    name: `${r.legal_first_name} ${r.legal_last_name}`,
    license: `${r.tdlr_license_type} ${r.tdlr_license_number}`,
    course: r.tdlr_course_number,
    completed: new Date(r.completed_at).toISOString().slice(0, 10),
    cert: r.certificate_number,
    status: r.status,
  }));
  return (
    <>
      <h1>Admin: TDLR reporting</h1>
      <p>Report completions to TDLR within 7 days (target: under 24 hours). <a href="/admin/outbox">View email outbox</a></p>
      <p><a className="btn secondary" href="/api/admin/export">Download TDLR CSV (unreported)</a> &nbsp; <a href="/api/admin/export?all=1">all completions</a></p>
      <div className="card"><AdminTable rows={rows} /></div>
    </>
  );
}
