import type { Metadata } from "next";
import type { ReactNode } from "react";
import "./globals.css";
import { tdlrApproved } from "@/lib/env";

export const metadata: Metadata = {
  title: "TexasTradeCE | 4-Hour Texas Electrician Continuing Education (2026 NEC)",
  description: "Online 4-hour Texas electrician continuing education covering the 2026 NEC, Texas electrician law, and NFPA 70E. $9.95 per electrician.",
};

export const dynamic = "force-dynamic";

export default function RootLayout({ children }: { children: ReactNode }) {
  const approved = tdlrApproved();
  return (
    <html lang="en">
      <body>
        {!approved && <div className="banner">Pending TDLR Approval: this course is not yet approved for CE credit. Certificates are watermarked SAMPLES only.</div>}
        <header className="site">
          <div className="in">
            <a className="logo" href="/">TexasTradeCE</a>
            <nav>
              <a href="/enroll">Enroll</a>
              <a href="/redeem">Redeem voucher</a>
              <a href="/course">My course</a>
              <a href="/login">Sign in</a>
            </nav>
          </div>
        </header>
        <main>{children}</main>
        <footer>
          TexasTradeCE is operated by Tyrant Inc. Questions: support@texastradece.com. Course content is original instruction written for this course and is not a reproduction of NFPA or NEC text.
        </footer>
      </body>
    </html>
  );
}
