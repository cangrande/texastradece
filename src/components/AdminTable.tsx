"use client";
import { useState } from "react";
import { postJson } from "./api";

type Row = { enrollment_id: string; email: string; name: string; license: string; course: string; completed: string; cert: string; status: string };

export function AdminTable({ rows }: { rows: Row[] }) {
  const [sel, setSel] = useState<string[]>([]);
  const [msg, setMsg] = useState("");
  async function mark() {
    const { data } = await postJson<{ reported: number }>("/api/admin/mark-reported", { enrollmentIds: sel });
    if (data.ok) window.location.reload();
    else setMsg(data.error ?? "Failed.");
  }
  return (
    <>
      <table>
        <thead><tr><th></th><th>Student</th><th>License</th><th>Course #</th><th>Completed</th><th>Certificate</th><th>Status</th></tr></thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.enrollment_id}>
              <td>{r.status === "completed" && <input type="checkbox" aria-label={`select ${r.email}`} checked={sel.includes(r.enrollment_id)} onChange={(e) => setSel(e.target.checked ? [...sel, r.enrollment_id] : sel.filter((x) => x !== r.enrollment_id))} />}</td>
              <td>{r.name}<br /><span className="muted">{r.email}</span></td>
              <td>{r.license}</td><td>{r.course}</td><td>{r.completed}</td><td>{r.cert}</td><td>{r.status}</td>
            </tr>
          ))}
          {rows.length === 0 && <tr><td colSpan={7}>No completions yet.</td></tr>}
        </tbody>
      </table>
      {msg && <p className="err">{msg}</p>}
      <p><button className="btn" disabled={sel.length === 0} onClick={mark}>Mark {sel.length} as reported to TDLR (sends confirmation emails)</button></p>
    </>
  );
}
