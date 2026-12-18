"use client";
import { useState } from "react";
import { postJson } from "./api";
import { StudentFields, formToObject } from "./StudentFields";

export function RedeemForm() {
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError("");
    setBusy(true);
    const { data } = await postJson("/api/redeem", formToObject(e.currentTarget));
    setBusy(false);
    if (data.ok) setDone(true);
    else setError(data.error ?? "Could not redeem.");
  }
  if (done) return <div className="card okmsg">Voucher redeemed. Check your email, then <a href="/login">sign in</a> to start.</div>;
  return (
    <form className="card" onSubmit={submit}>
      <label htmlFor="code">Voucher code</label>
      <input id="code" name="code" placeholder="TXCE-XXXX-XXXX" required />
      <StudentFields />
      {error && <div className="err" role="alert">{error}</div>}
      <p><button className="btn" disabled={busy}>{busy ? "Working..." : "Redeem voucher"}</button></p>
    </form>
  );
}
