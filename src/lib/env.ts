import { getCloudflareContext } from "@opennextjs/cloudflare";

export function env(): CloudflareEnv {
  return getCloudflareContext().env;
}

export function db(): D1Database {
  return env().DB;
}

export function tdlrApproved(): boolean {
  return env().NEXT_PUBLIC_TDLR_STATUS === "approved";
}

export function paymentMode(): "mock" | "stripe" {
  return env().PAYMENT_MODE === "mock" ? "mock" : "stripe";
}

export const COURSE_TITLE = "4-Hour Texas Electrician CE (2026 NEC)";
export const DRAFT_LABEL = "DRAFT - PENDING SME REVIEW";
export const REVIEWER_EMAIL = "reviewer@texastradece.com";
export const PRICE_SINGLE_CENTS = 995;
export const PRICE_BULK_CENTS = 795;
export const BULK_MIN_SEATS = 5;
export const BULK_MAX_SEATS = 200;
export const TOTAL_REQUIRED_SECONDS = 12000;
