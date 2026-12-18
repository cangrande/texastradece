// Curriculum metadata and quiz bank. Everything here is an ORIGINAL draft pending subject matter expert review.
export const DRAFT = "DRAFT - PENDING SME REVIEW";

export const lessons = [
  { id: "1.1", position: 1, title: "NEC Organization, Article 100 Definitions, Listing/Labeling and Torque", topic: "2026 NEC: Organization, Article 100 Definitions, Listing/Labeling & Torque", seconds: 1500 },
  { id: "1.2", position: 2, title: "New Article 120 (Load Calculations) and New Article 130 (Energy Management)", topic: "2026 NEC: New Article 120 (Load Calcs) & New Article 130 (Energy Management)", seconds: 1500 },
  { id: "1.3", position: 3, title: "GFCI (Texas 210.8(F) Amendment), AFCI and Surge Protection", topic: "2026 NEC: GFCI (incl. Texas 210.8(F) Amendment), AFCI & Surge Protection", seconds: 1500 },
  { id: "1.4", position: 4, title: "Services, Grounding/Bonding, EV Bidirectional Power and ESS", topic: "2026 NEC: Services, Grounding/Bonding, EV Bidirectional Power & ESS", seconds: 1500 },
  { id: "2.1", position: 5, title: "Texas Occupations Code Chapter 1305", topic: "Texas Electrician Law: Occupations Code Ch. 1305 (Licensing, Scope & Supervision)", seconds: 1500 },
  { id: "2.2", position: 6, title: "16 TAC Chapter 73", topic: "Texas Admin Rules: 16 TAC Ch. 73 (Contractors, Renewals, Ads & Enforcement)", seconds: 1500 },
  { id: "3.1", position: 7, title: "NFPA 70E: Safety Programs, Energized Work Permits and Lockout/Tagout", topic: "NFPA 70E: Safety Programs, Energized Work Permits & Lockout/Tagout (LOTO)", seconds: 1500 },
  { id: "3.2", position: 8, title: "NFPA 70E: Shock and Arc-Flash Risk, Boundaries, Labeling and PPE", topic: "NFPA 70E: Shock & Arc-Flash Risk Assessments, Boundaries, Labeling & PPE", seconds: 1500 },
];

// [prompt, [4 options], correctIndex, explanation]
export const quiz = {
  "1.1": [
    ["Which statement best describes the difference between a requirement written with \"shall\" and one written with \"shall be permitted\"?", ["Both are mandatory in every installation", "\"Shall\" is a requirement and \"shall be permitted\" is an option you may choose", "\"Shall be permitted\" is mandatory only for commercial buildings", "\"Shall\" applies only to inspectors"], 1, "The code uses \"shall\" for requirements and \"shall be permitted\" for allowed options that you are not forced to use."],
    ["A product is listed for dry locations only. What should you conclude?", ["It is fine for a wet location if it looks sturdy", "It has not been evaluated for wet locations, so use it only inside its listing", "The label is optional", "Any inspector must accept it anywhere"], 1, "A listing covers a specific use. Using the product outside the conditions it was evaluated for breaks the listing."],
    ["Why should you use a calibrated torque tool on terminals that have a stated tightening value?", ["Loose or over-tightened terminations can overheat or damage equipment, and the tool lets you apply the stated value", "It makes the work faster", "Torque values are only a suggestion", "Only aluminum conductors need torque"], 0, "Incorrect tightening is a common cause of overheating. A measuring tool is the way to hit the manufacturer's value."],
  ],
  "1.2": [
    ["In the 2026 NEC, where are load calculation methods gathered according to this course outline?", ["Article 100", "Article 120", "Article 130", "They were removed"], 1, "The course outline identifies a new Article 120 for load calculations."],
    ["What is the main idea of an energy management system under the new Article 130?", ["It replaces all overcurrent protection", "It monitors and limits load so total demand stays within a set limit", "It eliminates the need for load calculations", "It only applies to lighting"], 1, "Energy management controls limit or shift load. They do not replace overcurrent protection."],
    ["A customer wants to add an EV charger to an existing service. What is the best first step?", ["Install it and see if the main trips", "Recalculate the load for the whole service, including existing loads", "Ignore existing loads", "Replace the service without checking"], 1, "Adding a large load means recalculating the entire service so you know whether capacity remains."],
  ],
  "1.3": [
    ["What does a GFCI primarily protect against?", ["Overloaded conductors", "Shock from current leaking through an unintended path", "Voltage spikes from lightning", "Motor overheating"], 1, "A GFCI compares outgoing and returning current and opens quickly when current leaks, protecting people from shock."],
    ["Which device is designed to detect the signature of a dangerous arc and open the circuit to reduce fire risk?", ["GFCI", "SPD", "AFCI", "Ground rod"], 2, "An AFCI detects arcing conditions that an ordinary breaker may not see."],
    ["Texas adopted the 2026 NEC with a limited GFCI amendment at 210.8(F). What is the right practice?", ["Use only the national model code text", "Read the adopted state text and any local amendments, and confirm with the inspector", "Assume the amendment removes all GFCI requirements", "Ignore the amendment"], 1, "State and local amendments control. Confirm the exact adopted wording and local rules."],
  ],
  "1.4": [
    ["What is the key difference between grounding and bonding?", ["They are the same thing", "Grounding connects the system to earth, while bonding joins metal parts to provide a low-impedance fault path", "Bonding is only for communications systems", "Grounding trips the breaker"], 1, "Bonding gives fault current a low-impedance path back to the source so the overcurrent device can trip. Earth alone is a poor fault path."],
    ["Why must the neutral and equipment grounding conductors be kept separate downstream of the service disconnect?", ["To save copper", "A second connection creates parallel neutral paths and can energize metal parts", "It is only an aesthetic rule", "Inspectors prefer it"], 1, "Neutral current on a second path can flow on bonded metal parts and create shock and fire hazards."],
    ["What additional consideration applies when a building has an energy storage system or a bidirectional EV charger?", ["Nothing changes", "There is more than one source, so listing, disconnects, labeling and utility coordination matter", "They do not need a disconnect", "They must be hidden"], 1, "Additional sources can energize equipment even when the utility is off, so marking, disconnecting means, and coordination are needed."],
  ],
  "2.1": [
    ["Which agency administers electrician licensing in Texas under Occupations Code Chapter 1305?", ["The Federal Communications Commission", "The Texas Department of Licensing and Regulation (TDLR)", "The local fire department", "The utility company"], 1, "TDLR issues licenses, approves CE, investigates complaints, and enforces the law."],
    ["Why is the scope of each license important?", ["It is not important", "Working outside the scope of your license can lead to complaints and discipline", "Scope only matters for apprentices", "Scope only affects fees"], 1, "Each license has a defined scope. Working outside it is a common cause of complaints."],
    ["What should you do about a continuing education certificate?", ["Throw it away after renewal", "Keep a copy for at least 1 year in case of audit", "Give the only copy to your employer", "Post it online with your license number"], 1, "TDLR may audit CE. Keeping a copy for at least one year is the course standard."],
  ],
  "2.2": [
    ["What is 16 TAC Chapter 73 in general terms?", ["A federal statute", "The set of Texas administrative rules for electricians and contractors", "A NFPA standard", "A city ordinance"], 1, "It is TDLR's rule chapter that carries out the statute, covering contractors, renewals, advertising and enforcement."],
    ["A contractor advertises services. What is the safe practice?", ["Leave off the license number", "Include the required license information and only advertise services the license authorizes", "Use any title that sounds impressive", "Advertise only through third-party listings without checking them"], 1, "Advertising must identify the business correctly and must not promise work outside the license."],
    ["What should a licensee do if TDLR sends a notice during an investigation?", ["Ignore it", "Respond on time and honestly, and keep records", "Wait for a second notice", "Transfer the license to someone else"], 1, "Missed deadlines cause the most harm. Respond promptly and use the formal process if you disagree."],
  ],
  "3.1": [
    ["What is the preferred approach before working on electrical equipment?", ["Work live to save time", "Put the equipment into an electrically safe work condition whenever practical", "Rely on a tag only", "Skip the job briefing"], 1, "De-energizing, locking out, testing and grounding where needed is the first choice. Live work is the exception."],
    ["In the lockout/tagout sequence, which step proves the circuit is dead?", ["Applying a tag", "Testing with a rated tester, after checking the tester on a known source", "Telling the crew", "Closing the door"], 1, "Test before touch: verify the tester works, test the circuit, then verify the tester again."],
    ["Which statement about a written energized work permit is best?", ["Cost savings alone justify live work", "It records the justification, risk assessment, protective measures and approval", "It is never needed", "It replaces training"], 1, "A permit documents why de-energizing is not feasible and the controls and approvals. Inconvenience is not justification."],
  ],
  "3.2": [
    ["Which describes arc flash best?", ["Current passing through the body", "A sudden release of energy as current jumps across a gap, causing heat and a pressure wave", "A slow overload", "A communications fault"], 1, "Arc flash is an explosive release of thermal energy and pressure that can injure without contact."],
    ["Which factor most directly reduces incident energy?", ["Slower clearing of the fault", "Faster clearing by a properly maintained protective device and greater working distance", "Wearing everyday synthetic clothing", "Leaving doors open"], 1, "Lower clearing time and more distance reduce the energy a worker receives."],
    ["What should a field label on equipment likely to need energized work help a worker do?", ["Decorate the panel", "Choose the right protection by showing voltage, arc-flash boundary and incident energy or PPE information", "Replace the risk assessment", "Show the installer's name only"], 1, "Labels carry key information so workers can select appropriate protection, and they must be kept accurate."],
  ],
};
