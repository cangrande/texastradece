#!/usr/bin/env node
// Prints a REVIEWER_PASSWORD_HASH value for the TDLR reviewer login.
//   node scripts/hash-reviewer-password.mjs                       generate a strong random password and its hash
//   node scripts/hash-reviewer-password.mjs 'chosen-password'     hash a password you chose (min 12 chars)
// Production:
//   node scripts/hash-reviewer-password.mjs --hash-only 'chosen-password' | npx wrangler secret put REVIEWER_PASSWORD_HASH
import { pbkdf2Sync, randomBytes } from "node:crypto";
import { fileURLToPath } from "node:url";

export const ITERATIONS = 100000; // Workers PBKDF2 maximum

export function hashPassword(password) {
  const salt = randomBytes(16).toString("hex");
  const hash = pbkdf2Sync(password, Buffer.from(salt, "hex"), ITERATIONS, 32, "sha256").toString("hex");
  return `pbkdf2-sha256$${ITERATIONS}$${salt}$${hash}`;
}

export function randomPassword() {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789";
  const chars = Array.from(randomBytes(20), (b) => alphabet[b % alphabet.length]);
  return [0, 5, 10, 15].map((i) => chars.slice(i, i + 5).join("")).join("-");
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const hashOnly = args.includes("--hash-only");
  const given = args.find((a) => a !== "--hash-only");
  if (given !== undefined && given.length < 12) {
    console.error("Password must be at least 12 characters.");
    process.exit(1);
  }
  const password = given ?? randomPassword();
  const hash = hashPassword(password);
  if (hashOnly) process.stdout.write(hash);
  else console.log(`Password (give to TDLR, keep in your password manager):\n  ${password}\nREVIEWER_PASSWORD_HASH:\n  ${hash}`);
}
