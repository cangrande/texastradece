"use client";
import { useState } from "react";
import { postJson } from "./api";

export function ReviewerLoginForm() {
  const [email, setEmail] = useState("reviewer@texastradece.com");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setBusy(true);
    const { data } = await postJson("/api/auth/password", { email, password });
    if (data.ok) {
      window.location.href = "/course";
      return;
    }
    setBusy(false);
    setError(data.error ?? "Could not sign in.");
  }
  return (
    <div className="card">
      <form onSubmit={submit}>
        <label htmlFor="email">Username</label>
        <input id="email" type="email" required autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} />
        <label htmlFor="password">Password</label>
        <input id="password" type="password" required autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
        {error && <div className="err" role="alert">{error}</div>}
        <p><button className="btn" disabled={busy}>Sign in</button></p>
      </form>
    </div>
  );
}
