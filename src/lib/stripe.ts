import { hmacHex, timingSafeEqual } from "./crypto";

export const STRIPE_TOLERANCE_SECONDS = 300;

/** Builds a Stripe-Signature header value: t=<ts>,v1=HMAC_SHA256(secret, `${t}.${payload}`). */
export async function signStripePayload(payload: string, secret: string, t = Math.floor(Date.now() / 1000)): Promise<string> {
  return `t=${t},v1=${await hmacHex(secret, `${t}.${payload}`)}`;
}

export async function verifyStripeSignature(payload: string, header: string | null, secret: string): Promise<boolean> {
  if (!header || !secret) return false;
  let t = "";
  const v1: string[] = [];
  for (const part of header.split(",")) {
    const [k, v] = part.split("=");
    if (k === "t") t = v;
    else if (k === "v1" && v) v1.push(v);
  }
  const ts = Number(t);
  if (!t || !Number.isFinite(ts) || v1.length === 0) return false;
  if (Math.abs(Date.now() / 1000 - ts) > STRIPE_TOLERANCE_SECONDS) return false;
  const expected = await hmacHex(secret, `${t}.${payload}`);
  return v1.some((sig) => timingSafeEqual(sig, expected));
}

export async function createStripeCheckoutSession(opts: {
  secretKey: string;
  priceId: string;
  quantity: number;
  email: string;
  successUrl: string;
  cancelUrl: string;
  metadata: Record<string, string>;
}): Promise<{ id: string; url: string }> {
  const body = new URLSearchParams();
  body.set("mode", "payment");
  body.set("line_items[0][price]", opts.priceId);
  body.set("line_items[0][quantity]", String(opts.quantity));
  body.set("customer_email", opts.email);
  body.set("success_url", opts.successUrl);
  body.set("cancel_url", opts.cancelUrl);
  for (const [k, v] of Object.entries(opts.metadata)) body.set(`metadata[${k}]`, v);
  const res = await fetch("https://api.stripe.com/v1/checkout/sessions", {
    method: "POST",
    headers: { authorization: `Bearer ${opts.secretKey}`, "content-type": "application/x-www-form-urlencoded" },
    body,
  });
  const data = (await res.json()) as { id?: string; url?: string; error?: { message?: string } };
  if (!res.ok || !data.id || !data.url) throw new Error(data.error?.message ?? `Stripe error ${res.status}`);
  return { id: data.id, url: data.url };
}
