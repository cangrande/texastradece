import { timingSafeEqual, toHex } from "./crypto";

/**
 * Stored format: pbkdf2-sha256$<iterations>$<salt hex>$<hash hex>
 * Generate with: node scripts/hash-reviewer-password.mjs
 * 100,000 iterations is the maximum the Workers runtime allows for PBKDF2.
 */
export const PBKDF2_ITERATIONS = 100_000;

export async function pbkdf2Hex(password: string, saltHex: string, iterations: number): Promise<string> {
  const salt = Uint8Array.from(saltHex.match(/../g) ?? [], (h) => parseInt(h, 16));
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(password), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt, iterations }, key, 256);
  return toHex(bits);
}

export async function verifyPasswordHash(password: string, stored: string | undefined): Promise<boolean> {
  if (!stored || !password) return false;
  const [scheme, iter, salt, hash] = stored.split("$");
  const iterations = Number(iter);
  if (scheme !== "pbkdf2-sha256" || !Number.isInteger(iterations) || iterations < 10_000 || iterations > PBKDF2_ITERATIONS) return false;
  if (!/^[0-9a-f]{32,}$/.test(salt ?? "") || !/^[0-9a-f]{64}$/.test(hash ?? "")) return false;
  return timingSafeEqual(await pbkdf2Hex(password, salt, iterations), hash);
}
