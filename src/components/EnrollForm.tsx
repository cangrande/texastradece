"use client";
import { useState } from "react";
import { postJson } from "./api";
import { StudentFields, formToObject } from "./StudentFields";

export function EnrollForm({ mock }: { mock: boolean }) {
  const [tab, setTab] = useState<"single" | "bulk">(typeof window !== "undefined" && window.location.hash === "#bulk" ? "bulk" : "single");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [qty, setQty] = useState(5);

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError("");
    setBusy(true);
    const body = { ...formToObject(e.currentTarget), kind: tab };
    const { data } = await postJson<{ url: string }>("/api/checkout", body);
    if (data.ok && data.url) {
      window.location.href = data.url;
      return;
    }
    setError(data.error ?? "Something went wrong.");
    setBusy(false);
  }

  return (
    <div className="card">
      <div className="tabs">
        <button type="button" className={tab === "single" ? "on" : ""} onClick={() => setTab("single")}>Single enrollment $9.95</button>
        <button type="button" id="bulk" className={tab === "bulk" ? "on" : ""} onClick={() => setTab("bulk")}>Bulk 5+ seats $7.95/seat</button>
      </div>
      {mock && <p className="notice">Test mode: payments are simulated (PAYMENT_MODE=mock). No card is charged.</p>}
      <form onSubmit={submit}>
        {tab === "single" ? (
          <StudentFields />
        ) : (
          <>
            <label htmlFor="email">Purchaser email (vouchers are sent here)</label>
            <input id="email" name="email" type="email" required />
            <label htmlFor="company">Company name</label>
            <input id="company" name="company" />
            <label htmlFor="quantity">Seats (5 to 200)</label>
            <input id="quantity" name="quantity" type="number" min={5} max={200} value={qty} onChange={(e) => setQty(Number(e.target.value))} required />
            <p className="muted">Total: ${((qty || 0) * 7.95).toFixed(2)}. Each electrician enters their own license details when redeeming.</p>
          </>
        )}
        {error && <div className="err" role="alert">{error}</div>}
        <p><button className="btn" disabled={busy}>{busy ? "Working..." : "Continue to payment"}</button></p>
      </form>
    </div>
  );
}
