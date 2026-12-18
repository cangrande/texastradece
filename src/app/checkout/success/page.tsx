import { db } from "@/lib/env";

export const dynamic = "force-dynamic";

export default async function Success({ searchParams }: { searchParams: Promise<{ cs?: string }> }) {
  const { cs } = await searchParams;
  const pending = cs ? await db().prepare("SELECT kind FROM pending_checkouts WHERE id = ?").bind(cs).first<{ kind: string }>() : null;
  return (
    <>
      <h1>Thank you</h1>
      <div className="card">
        {pending?.kind === "bulk" ? (
          <p>Your voucher codes are being emailed to the purchaser address. Each electrician redeems theirs at <a href="/redeem">/redeem</a>.</p>
        ) : (
          <p>Payment received. We emailed a receipt. <a href="/login">Sign in</a> with the email you used (we send a one-time code) to start your course. If the enrollment does not appear within a minute, refresh the course page.</p>
        )}
      </div>
    </>
  );
}
