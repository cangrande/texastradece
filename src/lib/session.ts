import { cookies } from "next/headers";
import { b64urlDecode, b64urlEncode, hmacHex, timingSafeEqual } from "./crypto";
import { db, env } from "./env";

export const SESSION_COOKIE = "txce_session";
const SESSION_TTL_SECONDS = 7 * 24 * 3600;

export type User = {
  id: string;
  email: string;
  legal_first_name: string;
  legal_last_name: string;
  tdlr_license_number: string;
  tdlr_license_type: string;
  license_expiration_date: string | null;
  phone: string | null;
  role: string;
  created_at: number;
};

export async function signSession(userId: string): Promise<string> {
  const payload = b64urlEncode(JSON.stringify({ u: userId, e: Math.floor(Date.now() / 1000) + SESSION_TTL_SECONDS }));
  const sig = await hmacHex(env().SESSION_SECRET, payload);
  return `${payload}.${sig}`;
}

export async function verifySessionToken(token: string): Promise<string | null> {
  const [payload, sig] = token.split(".");
  if (!payload || !sig) return null;
  const expected = await hmacHex(env().SESSION_SECRET, payload);
  if (!timingSafeEqual(sig, expected)) return null;
  try {
    const data = JSON.parse(b64urlDecode(payload));
    if (typeof data.u !== "string" || typeof data.e !== "number") return null;
    if (data.e < Date.now() / 1000) return null;
    return data.u;
  } catch {
    return null;
  }
}

export function sessionCookieHeader(token: string, secure: boolean): string {
  return `${SESSION_COOKIE}=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${SESSION_TTL_SECONDS}${secure ? "; Secure" : ""}`;
}

export function clearCookieHeader(secure: boolean): string {
  return `${SESSION_COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${secure ? "; Secure" : ""}`;
}

export async function currentUser(): Promise<User | null> {
  const jar = await cookies();
  const token = jar.get(SESSION_COOKIE)?.value;
  if (!token) return null;
  const uid = await verifySessionToken(token);
  if (!uid) return null;
  return db().prepare("SELECT * FROM users WHERE id = ?").bind(uid).first<User>();
}

export function isAdmin(user: User | null): user is User {
  return !!user && user.role === "admin" && user.email.toLowerCase() === env().ADMIN_EMAIL.toLowerCase();
}
