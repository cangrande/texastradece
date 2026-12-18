"use client";
import { useState } from "react";
import { postJson } from "./api";

export function LoginForm({ next }: { next: string }) {
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [sent, setSent] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function request(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setBusy(true);
    const { data } = await postJson("/api/auth/request-otp", { email });
    setBusy(false);
    if (data.ok) setSent(true);
    else setError(data.error ?? "Could not send a code.");
  }
  async function verify(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setBusy(true);
    const { data } = await postJson("/api/auth/verify", { email, code });
    if (data.ok) {
      window.location.href = next;
      return;
    }
    setBusy(false);
    setError(data.error ?? "Could not verify.");
  }
  return (
    <div className="card">
      {!sent ? (
        <form onSubmit={request}>
          <label htmlFor="email">Email</label>
          <input id="email" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
          {error && <div className="err" role="alert">{error}</div>}
          <p><button className="btn" disabled={busy}>Email me a code</button></p>
        </form>
      ) : (
        <form onSubmit={verify}>
          <p>If an account exists for {email}, a 6-digit code was sent. It expires in 10 minutes.</p>
          <label htmlFor="code">6-digit code</label>
          <input id="code" inputMode="numeric" pattern="[0-9]{6}" maxLength={6} required value={code} onChange={(e) => setCode(e.target.value)} autoComplete="one-time-code" />
          {error && <div className="err" role="alert">{error}</div>}
          <p><button className="btn" disabled={busy}>Sign in</button></p>
        </form>
      )}
    </div>
  );
}
