"use client";
import { useState } from "react";
import { postJson } from "./api";

export function MockPay({ cs }: { cs: string }) {
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function pay() {
    setBusy(true);
    const { data } = await postJson<{ redirect: string }>("/api/mock-checkout/complete", { cs });
    if (data.ok && data.redirect) window.location.href = data.redirect;
    else {
      setError(data.error ?? "Mock payment failed.");
      setBusy(false);
    }
  }
  return (
    <>
      {error && <div className="err" role="alert">{error}</div>}
      <button className="btn" onClick={pay} disabled={busy}>Simulate successful payment</button>
    </>
  );
}
