import { db, env } from "@/lib/env";
import { verifyStripeSignature } from "@/lib/stripe";
import { fulfillCheckout, type CheckoutSessionObject } from "@/lib/fulfill";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const secret = env().STRIPE_WEBHOOK_SECRET;
  const payload = await req.text();
  if (!secret || !(await verifyStripeSignature(payload, req.headers.get("stripe-signature"), secret))) {
    return new Response("Invalid signature", { status: 400 });
  }
  let event: { id?: string; type?: string; data?: { object?: CheckoutSessionObject } };
  try {
    event = JSON.parse(payload);
  } catch {
    return new Response("Bad payload", { status: 400 });
  }
  if (!event.id || !event.type) return new Response("Bad event", { status: 400 });

  const d = db();
  // Idempotency: the first delivery inserts the row; any repeat of the same event id is acknowledged and skipped.
  const ins = await d.prepare("INSERT OR IGNORE INTO stripe_events (event_id, event_type, processed_at) VALUES (?, ?, ?)").bind(event.id, event.type, Date.now()).run();
  if (!ins.meta.changes) return Response.json({ ok: true, duplicate: true });

  try {
    if (event.type === "checkout.session.completed" && event.data?.object) {
      const result = await fulfillCheckout(event.data.object);
      return Response.json({ ok: true, result });
    }
    return Response.json({ ok: true, ignored: event.type });
  } catch (e) {
    console.error("webhook processing failed", e);
    // Release the idempotency key so Stripe's retry can run the fulfilment again.
    await d.prepare("DELETE FROM stripe_events WHERE event_id = ?").bind(event.id).run();
    return new Response("Processing error", { status: 500 });
  }
}
