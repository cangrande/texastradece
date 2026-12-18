import { tdlrApproved, COURSE_TITLE } from "@/lib/env";

export const dynamic = "force-dynamic";

const FAQ = [
  { q: "How many hours is the course?", a: "The course is 4 continuing education hours. One CE hour is 50 minutes of instruction, so the course contains 200 minutes of timed lesson content split into 8 lessons." },
  { q: "What topics does the 4-hour course cover?", a: "The outline covers the 2026 National Electrical Code (including new Articles 120 and 130 and GFCI, AFCI and surge protection), Texas Occupations Code Chapter 1305, 16 TAC Chapter 73, and NFPA 70E electrical safety." },
  { q: "Is seat time tracked?", a: "Yes. Time only counts while the lesson tab is visible, the server validates every heartbeat, and there is no partial credit. Each lesson also has a short quiz." },
  { q: "Is the course approved by TDLR?", a: "Approval is pending. Until TDLR issues a provider number and course number, this site shows Pending TDLR Approval and certificates are watermarked samples that are not valid for CE credit." },
  { q: "Can I take the same course twice?", a: "No. TDLR does not give credit for repeating the same course number, so enrollment is blocked for a license number that already has this course." },
  { q: "What does it cost?", a: "$9.95 for one electrician, or $7.95 per seat when you buy 5 or more voucher seats for a crew." },
  { q: "How long should I keep my certificate?", a: "Keep a copy of your certificate for at least 1 year in case TDLR audits your continuing education." },
];

export default function Home() {
  const approved = tdlrApproved();
  const ld = [
    {
      "@context": "https://schema.org",
      "@type": "Course",
      name: COURSE_TITLE,
      description: "Online 4-hour continuing education for Texas electricians covering the 2026 NEC, Texas electrician law and rules, and NFPA 70E.",
      provider: { "@type": "Organization", name: "TexasTradeCE", url: "https://texastradece.com" },
      timeRequired: "PT4H",
      inLanguage: "en-US",
      offers: { "@type": "Offer", price: "9.95", priceCurrency: "USD", availability: approved ? "https://schema.org/InStock" : "https://schema.org/PreOrder", url: "https://texastradece.com/enroll" },
      hasCourseInstance: { "@type": "CourseInstance", courseMode: "online", courseWorkload: "PT4H" },
    },
    {
      "@context": "https://schema.org",
      "@type": "FAQPage",
      mainEntity: FAQ.map((f) => ({ "@type": "Question", name: f.q, acceptedAnswer: { "@type": "Answer", text: f.a } })),
    },
  ];
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(ld).replace(/</g, "\\u003c") }} />
      <h1>4-Hour Texas Electrician Continuing Education (2026 NEC)</h1>
      <p>Finish your Texas electrician CE online from your phone or laptop. Eight short lessons, a quiz after each one, and an instant private certificate when TDLR approval is in place.</p>
      {!approved && <p className="notice"><strong>Pending TDLR Approval.</strong> We have not yet received TDLR approval. Enrollment is open for testing, but certificates are watermarked samples and do not count for CE credit.</p>}
      <p><a className="btn" href="/enroll">Enroll for $9.95</a> &nbsp; <a className="btn secondary" href="/enroll#bulk">Crew pricing $7.95/seat</a></p>

      <div className="grid2">
        <div className="card"><div className="price">$9.95</div><p>One electrician, 4.0 CE hours, 8 lessons, 24 review questions.</p></div>
        <div className="card"><div className="price">$7.95<span className="muted"> /seat</span></div><p>5 or more seats. We email voucher codes in the format TXCE-XXXX-XXXX that each electrician redeems.</p></div>
      </div>

      <h2>What you will study</h2>
      <ul>
        <li>2026 NEC: organization, Article 100 definitions, listing and labeling, torque</li>
        <li>2026 NEC: new Article 120 (load calculations) and new Article 130 (energy management)</li>
        <li>2026 NEC: GFCI including the Texas 210.8(F) amendment, AFCI, and surge protection</li>
        <li>2026 NEC: services, grounding and bonding, EV bidirectional power, energy storage systems</li>
        <li>Texas Occupations Code Chapter 1305: licensing, scope, and supervision</li>
        <li>16 TAC Chapter 73: contractors, renewals, advertising, enforcement</li>
        <li>NFPA 70E: safety programs, energized work permits, lockout/tagout, shock and arc-flash risk, PPE</li>
      </ul>

      <h2>How it works</h2>
      <ol>
        <li>Enter your legal name and TDLR license number.</li>
        <li>Sign in with an emailed one-time code.</li>
        <li>Complete each timed lesson and pass its quiz. The timer only runs while the tab is visible.</li>
        <li>Download your certificate and keep a copy for at least 1 year. We report completions to TDLR electronically.</li>
      </ol>

      <h2>Frequently asked questions</h2>
      {FAQ.map((f) => (
        <div className="card" key={f.q}><strong>{f.q}</strong><p>{f.a}</p></div>
      ))}
    </>
  );
}
