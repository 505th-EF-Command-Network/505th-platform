/**
 * AUX MOD UPDATE (approved mock 2026-12-23) — the text rules, with no database or Discord in here.
 * Used by Cortana (the post), the website API (checks) and the Hub page (live preview), so all three always agree.
 */
export type AuxForm = { version: string; added: string; changed: string; fixed: string; removed: string };
export type Section = { key: keyof Omit<AuxForm, "version">; name: string; lines: string[] };

export const SECTIONS = [["added", "Added"], ["changed", "Changed"], ["fixed", "Fixed"], ["removed", "Removed"]] as const;
export const MAX_VERSION = 40, MAX_FIELD = 1000, MAX_POST = 4000;
/** Room kept for the small footer line (logo, team name, time). */
const FOOTER = 100;

export const emptyForm = (): AuxForm => ({ version: "", added: "", changed: "", fixed: "", removed: "" });
/** "v2.26.0.0" / "V 2.26.0.0" → "2.26.0.0", so the title never says "V v2.26.0.0". */
export const cleanVersion = (v: unknown) => String(v ?? "").replace(/\s+/g, " ").trim().replace(/^v(?:ersion)?[\s.:]*(?=\d)/i, "");
/** One change per line. A bullet you typed yourself (•, -, *) is dropped, because the post adds its own. */
export const linesOf = (t: unknown) => String(t ?? "").split(/\r?\n/).map((l) => l.trim().replace(/^(?:•\s*|[-*](?:\s+|$))/, "").trim()).filter(Boolean);

export function cleanForm(raw: unknown): AuxForm {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const text = (k: string) => String(r[k] ?? "").replace(/\r\n/g, "\n").trim();
  return { version: cleanVersion(r.version), added: text("added"), changed: text("changed"), fixed: text("fixed"), removed: text("removed") };
}
/** Only the sections that have something in them. */
export const sectionsOf = (f: AuxForm): Section[] => SECTIONS.map(([key, name]) => ({ key, name, lines: linesOf(f[key]) })).filter((s) => s.lines.length);
/** "3 added · 3 changed · 1 fixed" */
export const countsOf = (f: AuxForm) => sectionsOf(f).map((s) => `${s.lines.length} ${s.name.toLowerCase()}`).join(" · ");
/** The text blocks of the card, in Discord's markdown: heading first, then one per section. */
export const textsOf = (f: AuxForm) => [`## Version ${cleanVersion(f.version)}\n-# ${countsOf(f)}`, ...sectionsOf(f).map((s) => `### ${s.name}\n${s.lines.map((l) => `- ${l}`).join("\n")}`)];
/** How much of Discord's 4,000 characters the whole card uses. */
export const lengthOf = (f: AuxForm) => textsOf(f).reduce((n, t) => n + t.length, 0) + FOOTER;

/** What is wrong with the form, or "" when it can be posted. */
export function problem(f: AuxForm): string {
  const v = cleanVersion(f.version);
  if (!v) return "Add a version.";
  if (v.length > MAX_VERSION) return `The version can have up to ${MAX_VERSION} characters.`;
  const long = SECTIONS.find(([k]) => f[k].length > MAX_FIELD);
  if (long) return `${long[1]} can have up to ${MAX_FIELD} characters.`;
  if (!sectionsOf(f).length) return "Add at least one change.";
  if (lengthOf(f) > MAX_POST) return "Too long for one Discord post. Make it shorter.";
  return "";
}
