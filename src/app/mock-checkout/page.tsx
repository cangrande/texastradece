import { notFound } from "next/navigation";
import { db, paymentMode } from "@/lib/env";
import { MockPay } from "@/components/MockPay";

export const dynamic = "force-dynamic";

export default async function MockCheckout({ searchParams }: { searchParams: Promise<{ cs?: string }> }) {
  if (paymentMode() !== "mock") notFound();
  const { cs } = await searchParams;
  const row = cs ? await db().prepare("SELECT id, kind, quantity, amount_cents FROM pending_checkouts WHERE id = ?").bind(cs).first<{ id: string; kind: string; quantity: number; amount_cents: number }>() : null;
  if (!row) notFound();
  return (
    <>
      <h1>Mock checkout</h1>
      <div className="card">
        <p className="notice">TEST MODE: no real payment. The button below sends a signed fake checkout.session.completed event to /api/webhooks/stripe.</p>
        <p>{row.kind === "bulk" ? `${row.quantity} voucher seats` : "1 enrollment"}: <strong>${(row.amount_cents / 100).toFixed(2)}</strong></p>
        <MockPay cs={row.id} />
      </div>
    </>
  );
}
