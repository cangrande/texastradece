import { LICENSE_TYPES } from "@/lib/enroll";

export function StudentFields({ includeEmail = true }: { includeEmail?: boolean }) {
  return (
    <>
      {includeEmail && (<><label htmlFor="email">Email</label><input id="email" name="email" type="email" required autoComplete="email" /></>)}
      <label htmlFor="first">Legal first name (as on your TDLR license)</label>
      <input id="first" name="first" required autoComplete="given-name" />
      <label htmlFor="last">Legal last name</label>
      <input id="last" name="last" required autoComplete="family-name" />
      <label htmlFor="license">TDLR license number</label>
      <input id="license" name="license" required />
      <label htmlFor="licenseType">License type</label>
      <select id="licenseType" name="licenseType" required defaultValue="">
        <option value="" disabled>Choose...</option>
        {LICENSE_TYPES.map((t) => (<option key={t} value={t}>{t}</option>))}
      </select>
      <label htmlFor="licenseExp">License expiration date (optional)</label>
      <input id="licenseExp" name="licenseExp" type="date" />
      <label htmlFor="phone">Phone (optional)</label>
      <input id="phone" name="phone" type="tel" autoComplete="tel" />
    </>
  );
}

export function formToObject(form: HTMLFormElement): Record<string, string> {
  return Object.fromEntries(new FormData(form).entries()) as Record<string, string>;
}
