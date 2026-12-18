// Seeds lessons, quiz questions and the two named accounts (admin + reviewer) into D1.
// Usage: node scripts/seed.mjs --local   (or --remote for a deployed database)
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { lessons, quiz, DRAFT } from "../content/curriculum.mjs";

const target = process.argv.includes("--remote") ? "--remote" : "--local";
const q = (s) => `'${String(s).replace(/'/g, "''")}'`;
const now = Date.now();
const lines = [];

const banner = `**${DRAFT}.** Original summary prepared for subject matter expert review. It does not reproduce NFPA or NEC text. Verify against the adopted code and rules before relying on it.\n\n`;

for (const l of lessons) {
  const body = banner + readFileSync(new URL(`../content/lessons/${l.id}.md`, import.meta.url), "utf8").trim();
  lines.push(
    `INSERT OR REPLACE INTO lessons (id, position, title, topic, required_seconds, body_markdown, review_status) VALUES (${q(l.id)}, ${l.position}, ${q(l.title)}, ${q(l.topic)}, ${l.seconds}, ${q(body)}, ${q(DRAFT)});`,
  );
}
let count = 0;
for (const [lessonId, qs] of Object.entries(quiz)) {
  qs.forEach(([prompt, options, correct, explanation], i) => {
    count++;
    lines.push(
      `INSERT OR REPLACE INTO quiz_questions (id, lesson_id, position, prompt, options_json, correct_index, explanation, review_status) VALUES (${q(`q-${lessonId}-${i + 1}`)}, ${q(lessonId)}, ${i + 1}, ${q(prompt)}, ${q(JSON.stringify(options))}, ${correct}, ${q(explanation)}, ${q(DRAFT)});`,
    );
  });
}
if (count !== 24) throw new Error(`expected 24 questions, got ${count}`);
const accounts = [
  ["seed-admin", "niccolo@tyrantinc.com", "Niccolo", "Admin", "ADMIN-0001", "Master Electrician", "admin"],
  ["seed-reviewer", "reviewer@texastradece.com", "TDLR", "Reviewer", "REVIEWER-TEST", "Master Electrician", "reviewer"],
];
for (const [id, email, f, l, lic, type, role] of accounts) {
  lines.push(
    `INSERT OR IGNORE INTO users (id, email, legal_first_name, legal_last_name, tdlr_license_number, tdlr_license_type, role, created_at) VALUES (${q(id)}, ${q(email)}, ${q(f)}, ${q(l)}, ${q(lic)}, ${q(type)}, ${q(role)}, ${now});`,
  );
}
mkdirSync(new URL("../.tmp/", import.meta.url), { recursive: true });
const file = new URL("../.tmp/seed.sql", import.meta.url).pathname;
writeFileSync(file, lines.join("\n") + "\n");
execFileSync("npx", ["wrangler", "d1", "execute", "texastradece-db", target, `--file=${file}`], { stdio: "inherit" });
console.log(`Seeded ${lessons.length} lessons, ${count} quiz questions, 2 accounts.`);
