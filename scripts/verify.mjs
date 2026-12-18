#!/usr/bin/env node
// End-to-end self-test against the local OpenNext preview (workerd via wrangler, local D1 + R2).
//
//   node scripts/verify.mjs                 start (reset DB, build, preview) a server, run checks, stop it
//   VERIFY_BASE=http://localhost:8787 node scripts/verify.mjs
//                                           use an already running preview (DB is NOT reset; data is unique per run)
//
// No test-only endpoints exist in the app. State that would take hours to produce (a completed course, a stale
// heartbeat clock) is seeded with `wrangler d1 execute --local`; the clock-jump test uses real 15s spacing.
import { execFileSync, spawn } from "node:child_process";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { createHmac } from "node:crypto";
import { quiz } from "../content/curriculum.mjs";

const ROOT = new URL("..", import.meta.url).pathname;
const BASE = process.env.VERIFY_BASE || "http://localhost:8787";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const RUN = Date.now().toString(36);

execFileSync("node", [`${ROOT}scripts/setup-local.mjs`], { cwd: ROOT, stdio: "ignore" }); // ensures local reviewer password exists
const vars = Object.fromEntries(
  readFileSync(`${ROOT}.dev.vars`, "utf8").split("\n").filter((l) => l.includes("=") && !l.startsWith("#")).map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1)]),
);
const WHSEC = vars.STRIPE_WEBHOOK_SECRET;
const REVIEWER_PW = readFileSync(`${ROOT}.reviewer-password.local`, "utf8").trim();
if (!WHSEC) throw new Error("STRIPE_WEBHOOK_SECRET missing from .dev.vars (run node scripts/setup-local.mjs)");

// ---------- helpers ----------
function d1(sql) {
  let out;
  try {
    out = execFileSync("npx", ["wrangler", "d1", "execute", "texastradece-db", "--local", "--json", "--command", sql], { cwd: ROOT, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
  } catch (e) {
    throw new Error(`d1 failed: ${String(e.stdout || "").slice(0, 400)} ${String(e.stderr || "").slice(0, 400)}`);
  }
  const parsed = JSON.parse(out.slice(out.indexOf("[")));
  return parsed[parsed.length - 1].results ?? [];
}
const esc = (s) => String(s).replace(/'/g, "''");

async function http(path, { method = "GET", body, cookie, headers = {}, raw } = {}) {
  const res = await fetch(BASE + path, {
    method,
    redirect: "manual",
    headers: { ...(body !== undefined ? { "content-type": "application/json" } : {}), ...(cookie ? { cookie } : {}), ...headers },
    body: raw ?? (body !== undefined ? JSON.stringify(body) : undefined),
  });
  const buf = Buffer.from(await res.arrayBuffer());
  let json = null;
  if ((res.headers.get("content-type") || "").includes("json")) {
    try { json = JSON.parse(buf.toString("utf8")); } catch { /* ignore */ }
  }
  return { status: res.status, headers: res.headers, buf, text: buf.toString("utf8"), json };
}

function stripeSig(payload, t = Math.floor(Date.now() / 1000), secret = WHSEC) {
  return `t=${t},v1=${createHmac("sha256", secret).update(`${t}.${payload}`).digest("hex")}`;
}
async function postWebhook(event, { sig } = {}) {
  const payload = JSON.stringify(event);
  return http("/api/webhooks/stripe", { method: "POST", raw: payload, headers: { "content-type": "application/json", "stripe-signature": sig ?? stripeSig(payload) } });
}
const completedEvent = (eventId, sessionId, metadata) => ({
  id: eventId, type: "checkout.session.completed", created: Math.floor(Date.now() / 1000),
  data: { object: { id: sessionId, payment_status: "paid", amount_total: metadata.kind === "bulk" ? 795 * Number(metadata.quantity) : 995, customer_email: metadata.email, metadata } },
});

async function login(email) {
  const r1 = await http("/api/auth/request-otp", { method: "POST", body: { email } });
  if (r1.status !== 200) throw new Error(`request-otp ${r1.status} ${r1.text}`);
  const rows = d1(`select body_text from dev_outbox where to_email='${esc(email)}' and subject like '%sign-in code%' order by created_at desc limit 1`);
  const code = /code is (\d{6})/.exec(rows[0]?.body_text ?? "")?.[1];
  if (!code) throw new Error("no OTP in dev_outbox for " + email);
  const r2 = await http("/api/auth/verify", { method: "POST", body: { email, code } });
  if (r2.status !== 200) throw new Error(`verify ${r2.status} ${r2.text}`);
  return r2.headers.getSetCookie()[0].split(";")[0];
}

const newStudent = (tag, extra = {}) => ({ email: `${tag}.${RUN}@example.com`, first: "Test", last: `Student${tag}`, license: `V${tag.toUpperCase()}${RUN}`.toUpperCase(), licenseType: "Master Electrician", ...extra });

/** Seed a student plus enrollment directly in D1. progress = "complete" | "almost" */
function seedEnrollment(s, progress, { status = "completed" } = {}) {
  const uid = `u-${s.license}`, eid = `e-${s.license}`;
  const done = progress === "complete";
  const now = Date.now();
  const sql = [
    `insert into users (id,email,legal_first_name,legal_last_name,tdlr_license_number,tdlr_license_type,role,created_at) values ('${uid}','${esc(s.email)}','${esc(s.first)}','${esc(s.last)}','${s.license}','${s.licenseType}','student',${now})`,
    `insert into enrollments (id,user_id,tdlr_course_number,status,total_seconds_completed,completed_at,certificate_number,created_at) values ('${eid}','${uid}','PENDING-ASSIGNMENT','${done ? status : "in_progress"}',${done ? 12000 : 10498},${done ? now : "null"},${done ? `'TXCE-2026-${s.license.slice(1, 2)}${s.license.slice(-5)}'` : "null"},${now})`,
    // lessons 1.1 - 3.1 fully done; lesson 3.2 either done or 1498s in with quiz not yet passed
    `insert into lesson_progress (id,enrollment_id,lesson_id,required_seconds,accumulated_seconds,quiz_passed,completed_at) select '${eid}-'||id,'${eid}',id,required_seconds,case when id='3.2' and ${done ? 0 : 1} then 1498 else required_seconds end,case when id='3.2' and ${done ? 0 : 1} then 0 else 1 end,case when id='3.2' and ${done ? 0 : 1} then null else ${now} end from lessons`,
  ].join(";");
  d1(sql);
  return { uid, eid };
}

// ---------- test runner ----------
const results = [];
async function check(id, name, fn) {
  const t0 = Date.now();
  try {
    const detail = await fn();
    results.push({ id, name, ok: true });
    console.log(`PASS  ${id}  ${name}${detail ? `  (${detail})` : ""}  [${((Date.now() - t0) / 1000).toFixed(1)}s]`);
  } catch (e) {
    results.push({ id, name, ok: false });
    console.log(`FAIL  ${id}  ${name}\n        ${e.message}`);
  }
}
const assert = (c, msg) => { if (!c) throw new Error(msg); };
const eq = (a, b, msg) => assert(a === b, `${msg}: expected ${JSON.stringify(b)}, got ${JSON.stringify(a)}`);

// ---------- server lifecycle ----------
let server = null;
async function up() { try { return (await fetch(BASE + "/")).status === 200; } catch { return false; } }
async function startServer() {
  const run = (args) => execFileSync("npm", args, { cwd: ROOT, stdio: "inherit" });
  console.log("Starting a fresh local preview (reset DB, opennextjs-cloudflare build, preview)...");
  run(["run", "db:reset", "--silent"]);
  run(["run", "cf:build", "--silent"]);
  server = spawn("npx", ["opennextjs-cloudflare", "preview", "--port", new URL(BASE).port || "8787"], { cwd: ROOT, detached: true, stdio: "ignore" });
  for (let i = 0; i < 90; i++) { if (await up()) return; await sleep(1000); }
  throw new Error("preview server did not start");
}
function stopServer() { if (server) { try { process.kill(-server.pid, "SIGTERM"); } catch { /* already gone */ } } }

// ---------- main ----------
async function main() {
  if (!(await up())) await startServer();
  else console.log(`Using running server at ${BASE} (DB not reset; test data is unique per run: ${RUN})`);

  const A = newStudent("a"); // student for checks 1, 4, 5
  let aSession, aCookie;

  await check("1", "$9.95 checkout provisions enrollment in D1", async () => {
    const r = await http("/api/checkout", { method: "POST", body: { kind: "single", email: A.email, first: A.first, last: A.last, license: A.license, licenseType: A.licenseType } });
    eq(r.status, 200, "checkout status");
    aSession = r.json.sessionId;
    assert(r.json.url.startsWith("/mock-checkout"), "expected mock checkout url");
    const pc = d1(`select amount_cents, kind from pending_checkouts where id='${aSession}'`)[0];
    eq(pc.amount_cents, 995, "amount_cents");
    eq((await http(r.json.url)).status, 200, "/mock-checkout page");
    const done = await http("/api/mock-checkout/complete", { method: "POST", body: { cs: aSession } });
    eq(done.status, 200, "mock complete (signed webhook) status");
    const enr = d1(`select e.id, e.status, e.tdlr_course_number, u.email from enrollments e join users u on u.id=e.user_id where e.stripe_session_id='${aSession}'`);
    eq(enr.length, 1, "enrollment rows");
    eq(enr[0].status, "in_progress", "enrollment status");
    eq(d1(`select count(*) n from lesson_progress where enrollment_id='${enr[0].id}'`)[0].n, 8, "lesson_progress rows");
    eq(d1(`select count(*) n from lesson_progress where enrollment_id='${enr[0].id}' and required_seconds=1500`)[0].n, 8, "1500s per lesson");
    return "enrollment + 8 lessons x 1500s";
  });

  await check("2", "5-seat bulk checkout generates 5 unique TXCE-XXXX-XXXX vouchers", async () => {
    const bad = await http("/api/checkout", { method: "POST", body: { kind: "bulk", email: `crew.${RUN}@example.com`, quantity: 4 } });
    eq(bad.status, 400, "4 seats must be rejected");
    const r = await http("/api/checkout", { method: "POST", body: { kind: "bulk", email: `crew.${RUN}@example.com`, company: "Verify Electric", quantity: 5 } });
    eq(r.status, 200, "bulk checkout");
    eq(d1(`select amount_cents a from pending_checkouts where id='${r.json.sessionId}'`)[0].a, 795 * 5, "bulk amount");
    eq((await http("/api/mock-checkout/complete", { method: "POST", body: { cs: r.json.sessionId } })).status, 200, "mock complete");
    const v = d1(`select code from vouchers where stripe_session_id='${r.json.sessionId}'`);
    eq(v.length, 5, "voucher count");
    assert(v.every((x) => /^TXCE-[A-Z0-9]{4}-[A-Z0-9]{4}$/.test(x.code)), "voucher format");
    eq(new Set(v.map((x) => x.code)).size, 5, "unique vouchers");
    // re-delivering the same session must not mint more
    await http("/api/mock-checkout/complete", { method: "POST", body: { cs: r.json.sessionId } });
    eq(d1(`select count(*) n from vouchers where stripe_session_id='${r.json.sessionId}'`)[0].n, 5, "vouchers after replay");
    // voucher redemption works and is single use
    const b = newStudent("b");
    const red = await http("/api/redeem", { method: "POST", body: { code: v[0].code, email: b.email, first: b.first, last: b.last, license: b.license, licenseType: b.licenseType } });
    eq(red.status, 200, "redeem");
    const again = await http("/api/redeem", { method: "POST", body: { code: v[0].code, email: `x${b.email}`, first: "X", last: "Y", license: b.license + "9", licenseType: b.licenseType } });
    eq(again.status, 409, "second redeem blocked");
    eq(d1(`select count(*) n from enrollments where voucher_code_used='${v[0].code}'`)[0].n, 1, "voucher enrollment rows");
    return "5 vouchers, redeem works once";
  });

  await check("3", "duplicate Stripe webhook event_id returns 200 without duplicating records", async () => {
    const s = newStudent("c");
    const ev = completedEvent(`evt_verify_${RUN}`, `cs_verify_${RUN}`, { kind: "single", email: s.email, first: s.first, last: s.last, license: s.license, licenseType: s.licenseType });
    const r1 = await postWebhook(ev);
    const r2 = await postWebhook(ev);
    eq(r1.status, 200, "first delivery");
    eq(r2.status, 200, "second delivery");
    assert(r2.json?.duplicate === true, "second delivery should be flagged duplicate");
    eq(d1(`select count(*) n from enrollments where stripe_session_id='cs_verify_${RUN}'`)[0].n, 1, "enrollments");
    eq(d1(`select count(*) n from stripe_events where event_id='evt_verify_${RUN}'`)[0].n, 1, "stripe_events rows");
    eq(d1(`select count(*) n from dev_outbox where to_email='${esc(s.email)}'`)[0].n, 1, "receipt emails");
    return "2 deliveries, 1 enrollment, 1 stripe_events row";
  });

  await check("4", "duplicate TDLR Course # enrollment for the same license number is blocked", async () => {
    const before = d1("select count(*) n from pending_checkouts")[0].n;
    const variant = A.license.toLowerCase().replace(/^(.{2})/, "$1 ");
    const r = await http("/api/checkout", { method: "POST", body: { kind: "single", email: `other.${RUN}@example.com`, first: "Dup", last: "Licensee", license: variant, licenseType: A.licenseType } });
    eq(r.status, 409, "checkout status");
    eq(r.json.code, "duplicate_course", "error code");
    eq(d1("select count(*) n from pending_checkouts")[0].n, before, "no checkout session (no charge) was created");
    // belt and braces: a paid webhook for a duplicate license must not create a second enrollment
    const ev = completedEvent(`evt_dup_${RUN}`, `cs_dup_${RUN}`, { kind: "single", email: `other.${RUN}@example.com`, first: "Dup", last: "Licensee", license: A.license, licenseType: A.licenseType });
    eq((await postWebhook(ev)).status, 200, "webhook ack");
    eq(d1(`select count(*) n from enrollments e join users u on u.id=e.user_id where u.tdlr_license_number='${A.license}'`)[0].n, 1, "enrollments for license");
    return "blocked at checkout (409) and at webhook";
  });

  await check("5", "heartbeat rejects forged >20s clock jumps (real 15s spacing for the credit test)", async () => {
    aCookie = await login(A.email);
    const hb = (extra = {}) => http("/api/progress/heartbeat", { method: "POST", cookie: aCookie, body: { lessonId: "1.1", event: "beat", ...extra } });
    const h1 = await hb();
    eq(h1.status, 200, "first beat");
    eq(h1.json.credited, 0, "first beat starts the clock without credit");
    await sleep(15_000);
    const h2 = await hb({ seconds: 99999, credited: 99999 }); // client-supplied durations must be ignored
    eq(h2.status, 200, "15s beat");
    assert(h2.json.credited >= 14 && h2.json.credited <= 16, `15s spacing should credit 14-16s, got ${h2.json.credited}`);
    const acc = h2.json.accumulated;
    const h3 = await hb(); // immediate repeat: cannot earn more than real elapsed time
    assert(h3.json.credited <= 1, `rapid beat credited ${h3.json.credited}`);
    // forge a clock jump: pretend the previous heartbeat was 60s ago
    d1(`update enrollments set last_heartbeat_at = ${Date.now() - 60_000} where stripe_session_id='${aSession}'`);
    const before = d1(`select total_seconds_completed t from enrollments where stripe_session_id='${aSession}'`)[0].t;
    const h4 = await hb();
    eq(h4.status, 409, "forged 60s gap status");
    eq(h4.json.credited, 0, "forged gap credit");
    eq(h4.json.reason, "gap_too_large_no_credit", "reason");
    eq(d1(`select total_seconds_completed t from enrollments where stripe_session_id='${aSession}'`)[0].t, before, "total unchanged by rejected beat");
    // slightly over the limit (25s) is rejected too
    d1(`update enrollments set last_heartbeat_at = ${Date.now() - 25_000} where stripe_session_id='${aSession}'`);
    eq((await hb()).json.credited, 0, "25s gap credit");
    // locked lesson cannot accrue time
    const locked = await http("/api/progress/heartbeat", { method: "POST", cookie: aCookie, body: { lessonId: "1.2" } });
    eq(locked.status, 409, "locked lesson heartbeat");
    // unauthenticated heartbeat
    eq((await http("/api/progress/heartbeat", { method: "POST", body: { lessonId: "1.1" } })).status, 401, "unauth heartbeat");
    return `credited ${h2.json.credited}s for a 15s gap; ${acc}s total; 60s and 25s gaps earned 0`;
  });

  const C = newStudent("d"); // completed-course student for checks 6 and 7
  const D = seedEnrollment(C, "complete");

  await check("6", "/api/certificate/[id] is 403 unauthenticated and a watermarked SAMPLE when status=pending", async () => {
    const un = await http(`/api/certificate/${D.eid}`);
    eq(un.status, 403, "unauthenticated");
    const other = await http(`/api/certificate/${D.eid}`, { cookie: aCookie });
    eq(other.status, 403, "another student's session");
    const owner = await login(C.email);
    const ok = await http(`/api/certificate/${D.eid}`, { cookie: owner });
    eq(ok.status, 200, "owner");
    eq(ok.headers.get("content-type"), "application/pdf", "content type");
    eq(ok.headers.get("x-certificate-mode"), "sample", "mode header (NEXT_PUBLIC_TDLR_STATUS is pending)");
    assert(ok.buf.subarray(0, 5).toString() === "%PDF-", "PDF magic bytes");
    assert((ok.headers.get("content-disposition") || "").includes("SAMPLE"), "SAMPLE in filename");
    assert(ok.buf.length > 1500, "PDF has content");
    const nope = await http("/api/certificate/not-a-real-id", { cookie: owner });
    eq(nope.status, 403, "unknown id");
    return `PDF ${ok.buf.length} bytes, mode=sample`;
  });

  await check("7", "/admin exports valid TDLR CSV and logs confirmation email to dev_outbox", async () => {
    // a second completed student whose last name tries a spreadsheet formula
    const E = newStudent("e", { last: '=HYPERLINK("http://x")' });
    const De = seedEnrollment(E, "complete");
    eq((await http("/admin")).status, 307, "unauthenticated /admin redirects to login");
    const studentCookie = await login(C.email);
    eq((await http("/api/admin/export", { cookie: studentCookie })).status, 403, "student cannot export");
    eq((await http("/admin", { cookie: studentCookie })).status, 404, "student cannot see /admin");
    eq((await http("/admin/outbox", { cookie: studentCookie })).status, 404, "student cannot see /admin/outbox");
    const admin = await login("niccolo@tyrantinc.com");
    eq((await http("/admin", { cookie: admin })).status, 200, "/admin as admin");
    eq((await http("/admin/outbox", { cookie: admin })).status, 200, "/admin/outbox as admin");
    const csv = await http("/api/admin/export", { cookie: admin });
    eq(csv.status, 200, "export status");
    assert((csv.headers.get("content-type") || "").startsWith("text/csv"), "csv content type");
    const lines = csv.text.trim().split("\r\n");
    eq(lines[0], "Provider Number,Course Number,License Number,License Type,Last Name,First Name,Email,Completion Date,CE Hours,Certificate Number", "header");
    const row = lines.find((l) => l.includes(C.license));
    assert(row, "completed student present in CSV");
    const cols = row.split(",");
    eq(cols.length, 10, "10 columns");
    eq(cols[8], "4.0", "CE hours");
    assert(/^\d{4}-\d{2}-\d{2}$/.test(cols[7]), "ISO completion date");
    assert(/^TXCE-/.test(cols[9]), "certificate number");
    const formula = lines.find((l) => l.includes(E.license));
    assert(formula && formula.includes(`"'=HYPERLINK(""http://x"")"`), "formula injection neutralised and CSV-quoted: " + formula);
    // mark reported -> confirmation emails in dev_outbox, status flips, no longer in unreported export
    const mark = await http("/api/admin/mark-reported", { method: "POST", cookie: admin, body: { enrollmentIds: [D.eid, De.eid] } });
    eq(mark.status, 200, "mark reported");
    eq(mark.json.reported, 2, "reported count");
    eq(d1(`select status from enrollments where id='${D.eid}'`)[0].status, "reported_to_tdlr", "status");
    assert(d1(`select tdlr_reported_at t from enrollments where id='${D.eid}'`)[0].t > 0, "tdlr_reported_at set");
    const mails = d1(`select subject from dev_outbox where to_email='${esc(C.email)}' and subject like '%reported to TDLR%'`);
    eq(mails.length, 1, "confirmation email to licensee in dev_outbox");
    eq(d1(`select count(*) n from audit_logs where enrollment_id='${D.eid}' and event_type='tdlr_reported'`)[0].n, 1, "audit log");
    const again = await http("/api/admin/mark-reported", { method: "POST", cookie: admin, body: { enrollmentIds: [D.eid] } });
    eq(again.json.reported, 0, "double-report is a no-op");
    assert(!(await http("/api/admin/export", { cookie: admin })).text.includes(C.license), "reported row leaves the default export");
    return "CSV header+rows valid, formula-safe; 2 marked reported; confirmation mail logged";
  });

  // ---- additional checks beyond the 7 required ----
  await check("X1", "EXTRA: lesson gating, reviewer unlocks all 8 lessons, quiz needs seat time", async () => {
    const st = await http("/api/course", { cookie: aCookie });
    eq(st.json.state.lessons.filter((l) => l.unlocked).length, 1, "student sees 1 unlocked lesson");
    eq((await http("/api/lesson/1.2", { cookie: aCookie })).status, 403, "locked lesson body");
    eq((await http("/api/quiz?lessonId=1.1", { cookie: aCookie })).status, 403, "quiz before seat time");
    eq((await http("/api/course")).status, 401, "unauth course state");
    const rev = await login("reviewer@texastradece.com");
    const rs = await http("/api/course", { cookie: rev });
    eq(rs.json.state.lessons.filter((l) => l.unlocked).length, 8, "reviewer unlocked lessons");
    eq(rs.json.state.reviewer, true, "reviewer flag");
    eq((await http("/api/lesson/3.2", { cookie: rev })).status, 200, "reviewer opens last lesson");
    const page = await http("/course", { cookie: rev });
    assert(page.text.includes("Reviewer fast-inspect mode"), "reviewer banner on /course");
    const lesson = (await http("/api/lesson/1.1", { cookie: rev })).json.lesson;
    assert(lesson.review_status === "DRAFT - PENDING SME REVIEW", "lesson draft label in seed data");
    assert(lesson.body_markdown.split(/\s+/).length > 800, "lesson is substantial (>800 words)");
    eq(d1("select count(*) n from lessons where review_status='DRAFT - PENDING SME REVIEW'")[0].n, 8, "8 draft lessons");
    eq(d1("select count(*) n from quiz_questions where review_status='DRAFT - PENDING SME REVIEW'")[0].n, 24, "24 draft questions");
  });

  await check("X2", "EXTRA: end-to-end completion (seat time + quiz gate) issues a certificate and email", async () => {
    const F = newStudent("f");
    const Df = seedEnrollment(F, "almost");
    const cookie = await login(F.email);
    const hb = () => http("/api/progress/heartbeat", { method: "POST", cookie, body: { lessonId: "3.2" } });
    await hb();
    await sleep(4000);
    const h = await hb();
    eq(h.json.lessonTimeMet, true, "lesson time met");
    eq(h.json.accumulated, 1500, "capped at required seconds");
    eq(d1(`select status from enrollments where id='${Df.eid}'`)[0].status, "in_progress", "quiz gate holds completion");
    const qs = await http("/api/quiz?lessonId=3.2", { cookie });
    eq(qs.status, 200, "quiz available after seat time");
    assert(qs.json.questions.length === 3 && qs.json.questions.every((q) => q.correct_index === undefined && q.explanation === undefined), "answers not leaked");
    const wrong = await http("/api/quiz", { method: "POST", cookie, body: { lessonId: "3.2", answers: [0, 0, 0] } });
    eq(wrong.json.passed, false, "wrong answers do not pass");
    eq(d1(`select status from enrollments where id='${Df.eid}'`)[0].status, "in_progress", "still in progress after failed quiz");
    const answers = quiz["3.2"].map((q) => q[2]);
    const good = await http("/api/quiz", { method: "POST", cookie, body: { lessonId: "3.2", answers } });
    eq(good.json.passed, true, "correct answers pass");
    const enr = d1(`select status, certificate_number from enrollments where id='${Df.eid}'`)[0];
    eq(enr.status, "completed", "enrollment completed");
    assert(/^TXCE-\d{4}-[A-Z0-9]{6}$/.test(enr.certificate_number), "certificate number format");
    eq(d1(`select count(*) n from dev_outbox where to_email='${esc(F.email)}' and subject like 'Course complete%'`)[0].n, 1, "completion email");
    const pdf = await http(`/api/certificate/${Df.eid}`, { cookie });
    eq(pdf.status, 200, "certificate after completion");
    return "heartbeats -> quiz -> completed -> sample certificate";
  });

  await check("X3", "EXTRA: OTP is hashed, locks after 5 bad attempts; webhook rejects bad/stale signatures", async () => {
    const G = newStudent("g");
    seedEnrollment(G, "almost");
    await http("/api/auth/request-otp", { method: "POST", body: { email: G.email } });
    const real = /code is (\d{6})/.exec(d1(`select body_text from dev_outbox where to_email='${esc(G.email)}' order by created_at desc limit 1`)[0].body_text)[1];
    const stored = d1(`select code_hash from auth_otps where email='${esc(G.email)}' order by created_at desc limit 1`)[0].code_hash;
    assert(/^[0-9a-f]{64}$/.test(stored) && !stored.includes(real), "otp stored as sha-256 hex");
    const wrongCode = real === "000000" ? "111111" : "000000";
    for (let i = 0; i < 5; i++) eq((await http("/api/auth/verify", { method: "POST", body: { email: G.email, code: wrongCode } })).status, 401, `bad attempt ${i + 1}`);
    eq((await http("/api/auth/verify", { method: "POST", body: { email: G.email, code: real } })).status, 401, "correct code rejected after lockout");
    eq(d1(`select attempts from auth_otps where email='${esc(G.email)}' order by created_at desc limit 1`)[0].attempts, 5, "attempts recorded");
    d1(`update auth_otps set expires_at = ${Date.now() - 1} where email='${esc(G.email)}'`);
    const ev = completedEvent(`evt_sig_${RUN}`, `cs_sig_${RUN}`, { kind: "single", email: `sig.${RUN}@example.com`, first: "S", last: "Ig", license: `SIG${RUN}`.toUpperCase(), licenseType: "Master Electrician" });
    const p = JSON.stringify(ev);
    eq((await postWebhook(ev, { sig: "t=1,v1=deadbeef" })).status, 400, "bad signature");
    eq((await postWebhook(ev, { sig: stripeSig(p, Math.floor(Date.now() / 1000) - 3600) })).status, 400, "stale timestamp");
    eq((await postWebhook(ev, { sig: stripeSig(p, undefined, "whsec_wrong") })).status, 400, "wrong secret");
    eq(d1(`select count(*) n from enrollments where stripe_session_id='cs_sig_${RUN}'`)[0].n, 0, "nothing created");
  });

  await check("X4", "EXTRA: landing page has Course + FAQPage JSON-LD and the Pending TDLR Approval banner; no em/en dashes in repo copy", async () => {
    const home = await http("/");
    eq(home.status, 200, "home");
    assert(home.text.includes('"@type":"Course"') && home.text.includes('"@type":"FAQPage"'), "JSON-LD types");
    assert(home.text.includes("Pending TDLR Approval"), "banner");
    for (const p of ["/enroll", "/redeem", "/login", "/course"]) {
      const r = await http(p);
      assert([200, 307].includes(r.status), `${p} -> ${r.status}`);
      assert(!/[\u2013\u2014]/.test(r.text), `${p} contains an em/en dash`);
    }
    assert(!/[\u2013\u2014]/.test(home.text), "home contains an em/en dash");
    const bad = [];
    const walk = (dir) => {
      for (const f of readdirSync(dir)) {
        if (["node_modules", ".next", ".open-next", ".wrangler", ".git", ".tmp"].includes(f)) continue;
        const p = `${dir}/${f}`;
        if (statSync(p).isDirectory()) walk(p);
        else if (/\.(md|mjs|ts|tsx|css|jsonc?|sql|sh)$/.test(f) && !/^PRD/.test(f) && f !== "package-lock.json" && f !== "cloudflare-runtime.d.ts" && /[\u2013\u2014]/.test(readFileSync(p, "utf8"))) bad.push(p.replace(ROOT, ""));
      }
    };
    walk(ROOT.replace(/\/$/, ""));
    eq(bad.length, 0, `dash characters found in: ${bad.join(", ")}`);
    eq(d1("select count(*) n from lessons where body_markdown like '%DRAFT - PENDING SME REVIEW%'")[0].n, 8, "draft label inside lesson bodies");
  });

  await check("X5", "EXTRA: TDLR reviewer static password login (hashed secret, reviewer-only, rate limited); students stay OTP-only", async () => {
    const pw = (email, password) => http("/api/auth/password", { method: "POST", body: { email, password } });
    d1("delete from password_login_attempts");
    const good = await pw("reviewer@texastradece.com", REVIEWER_PW);
    eq(good.status, 200, "correct reviewer password");
    const cookie = good.headers.getSetCookie()[0].split(";")[0];
    const rs = await http("/api/course", { cookie });
    eq(rs.json.state.reviewer, true, "password session is the reviewer");
    eq(rs.json.state.lessons.filter((l) => l.unlocked).length, 8, "all 8 lessons unlocked via password login");
    eq((await pw("Reviewer@TexasTradeCE.com", REVIEWER_PW)).status, 200, "username is case-insensitive");
    eq((await pw("reviewer@texastradece.com", REVIEWER_PW + "x")).status, 401, "wrong password");
    eq((await pw("niccolo@tyrantinc.com", REVIEWER_PW)).status, 401, "admin cannot use password login");
    eq((await pw(A.email, REVIEWER_PW)).status, 401, "student cannot use password login");
    assert(!readFileSync(`${ROOT}.dev.vars`, "utf8").includes(REVIEWER_PW), "plaintext password not in .dev.vars");
    const page = await http("/login/reviewer");
    eq(page.status, 200, "/login/reviewer page");
    for (let i = 0; i < 7; i++) await pw("reviewer@texastradece.com", "wrong-password-" + i);
    eq((await pw("reviewer@texastradece.com", REVIEWER_PW)).status, 429, "locked after 10 failures even with correct password");
    d1("delete from password_login_attempts");
    return "password login works, reviewer only, 429 after 10 failures";
  });

  const failed = results.filter((r) => !r.ok);
  const core = results.filter((r) => /^[1-7]$/.test(r.id));
  console.log("\n==== SUMMARY ====");
  console.log(`Required checks (PRD section 6): ${core.filter((r) => r.ok).length}/7 PASS`);
  console.log(`All checks: ${results.length - failed.length}/${results.length} PASS`);
  return failed.length === 0 && core.length === 7 ? 0 : 1;
}

let code = 1;
try { code = await main(); } catch (e) { console.error("verify crashed:", e); } finally { stopServer(); }
process.exit(code);
