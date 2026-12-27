/**
 * ROADMAP PICTURE, the rules (approved mock 2026-12-27). Pure: no database, tested in picture-core.test.ts.
 * public  = for everyone: only points on the list "all". Everything else that may be hinted at is one number on the red CLASSIFIED card.
 * patreon = the same, and the red card is unlocked: it names the points on the list "sup". Surprises stay a number.
 * One row per project type, only from the projects of points this picture may show. Private and cancelled projects never count.
 */
import { TYPES } from "../projects/view-core.ts";
import type { List, Stage } from "./post-core.ts";

export type PicKind = "public" | "patreon";
export type PicProject = { category: string; status: string; tasks: { done: boolean; parent: string | null }[] };
/** proj = the linked project, or null when there is none or it may not be used (private, deleted). off = the project is cancelled. */
export type PicPoint = { title: string; when: string; stage: Stage; list: List; tease: boolean; off?: boolean; proj: PicProject | null };
export type Mark = "done" | "now" | "plan" | "more";
export type Pic = {
  kind: PicKind; year: number; updated: string;
  quarters: { name: string; months: string; items: { text: string; mark: Mark }[] }[];
  secret: { open: boolean; title: string; when: string; lines: string[]; foot: string };
  rows: { type: string; info: string; pct: number; status: "now" | "plan" | "hold" | "done" }[];
  /** Types that have no row, because there are more than 12. */
  more: number;
};

const MONTHS = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];
/** What a type is about: the grey text in its row. */
export const INFO: Record<string, string> = {
  "Aux Mod": "Core framework and systems", Weapons: "Weapons and attachments", "Custom Armors": "505th armor and gear", Assets: "Vehicles, props and equipment", Zeus: "Zeus modules and mission support",
  Website: "Public site and member portal", Hub: "Staff app and team workspace", "Bot (Cortana)": "Discord bot and automation", "Mech Systems": "Design, systems and balance", "Logos & Brand": "Official logos and media",
  Documentation: "Guides for users and developers", Operations: "Campaigns and operations", Training: "Training missions and tools", Recruitment: "Recruiting and first steps", Admin: "Unit administration", Other: "Other 505th projects",
};
export const MAX_ROWS = 12;

/** "Mar 2027", "March 2027", "Q1 2027", "2027-03-31" → { y: 2027, q: 1 }. Other text ("Spring") has no quarter. */
export function quarterOf(when: string): { y: number; q: number } | null {
  const s = when.trim().toUpperCase(), d = /^(20\d\d)-(\d\d)-\d\d$/.exec(s), k = /^Q([1-4])\s*(20\d\d)$/.exec(s), m = /^([A-Z]{3})[A-Z]*\.?\s+(20\d\d)$/.exec(s);
  if (d && +d[2]! >= 1 && +d[2]! <= 12) return { y: +d[1]!, q: Math.ceil(+d[2]! / 3) };
  if (k) return { y: +k[2]!, q: +k[1]! };
  const i = m ? MONTHS.indexOf(m[1]!) : -1;
  return i < 0 ? null : { y: +m![2]!, q: Math.floor(i / 3) + 1 };
}
/** The year the picture shows by itself: this year, and from 1 December the next one. today = YYYY-MM-DD */
export const pictureYear = (today: string) => +today.slice(0, 4) + (today.slice(5, 7) === "12" ? 1 : 0);

/** Status and due date of a linked project fill its point. A private or deleted project fills nothing, but a cancelled one is off, private or not. */
export function fromProject<T extends { stage: Stage; when: string }>(p: T, proj: { status: string; deadline?: string; privacy?: string } | null): T & { off: boolean } {
  const off = proj?.status === "cancel";
  if (!proj || proj.privacy === "private") return { ...p, off };
  const stage: Stage = ({ active: "now", planning: "next", hold: "later", done: "done" } as Record<string, Stage>)[proj.status] ?? p.stage, d = proj.deadline ?? "";
  return { ...p, stage, when: /^20\d\d-\d\d-\d\d$/.test(d) ? `${MONTHS[+d.slice(5, 7) - 1]!.charAt(0)}${MONTHS[+d.slice(5, 7) - 1]!.slice(1).toLowerCase()} ${d.slice(0, 4)}` : p.when, off };
}

/** Only letters the picture fonts have. */
const clean = (s: string) => s.normalize("NFC").replace(/[\u2018\u2019]/g, "'").replace(/[\u201c\u201d]/g, '"').replace(/[\u2013\u2014\u2192]/g, "-").replace(/[^\u0020-\u007e\u00a1-\u00ff]/g, "").replace(/\s+/g, " ").trim() || "Project";
const MARK: Record<Stage, Mark> = { done: "done", now: "now", next: "plan", later: "plan" };
const ORDER: Record<Stage, number> = { done: 0, now: 1, next: 2, later: 3 };
const num = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
/** The first lines, and "+ n more" when they don't fit. */
const cut = <T,>(l: T[], max: number, more: (n: number) => T) => (l.length > max ? [...l.slice(0, max - 1), more(l.length - max + 1)] : l);

export function buildPicture(all: PicPoint[], kind: PicKind, year: number, today: string): Pic {
  const pts = all.filter((p) => !p.off), shown = pts.filter((p) => p.list === "all"), sup = pts.filter((p) => p.list === "sup"), sur = pts.filter((p) => p.list === "surprise" && p.tease).length;
  const at = (p: PicPoint) => quarterOf(p.when), past = year < pictureYear(today);
  const quarters = [1, 2, 3, 4].map((q) => {
    const l = shown.filter((p) => { const x = at(p); return x?.y === year && x.q === q; }).sort((a, b) => ORDER[a.stage] - ORDER[b.stage]);
    return { name: `Q${q} ${year}`, months: `${MONTHS[q * 3 - 3]} - ${MONTHS[q * 3 - 1]}`, items: cut(l.map((p) => ({ text: clean(p.title), mark: MARK[p.stage] })), 4, (n) => ({ text: `${n} more`, mark: "more" as Mark })) };
  });

  const hidden = sup.length + sur, open = kind === "patreon";
  // "Q1 2028+" is only said when it is true for everything behind the lock.
  const later = [...sup, ...pts.filter((p) => p.list === "surprise" && p.tease)].every((p) => { const x = at(p); return !!x && x.y > year; });
  const secret = open
    ? { open, title: "UNLOCKED", when: "PATREON ONLY", lines: cut(sup.map((p) => { const x = at(p); return clean(p.title) + (x ? ` (Q${x.q} ${x.y})` : ""); }), 3, (n) => `+ ${n} more`), foot: sur ? `+ ${num(sur, "surprise", "surprises")} coming` : "" }
    : { open, title: "CLASSIFIED", when: later ? `Q1 ${year + 1}+` : "DATE HIDDEN", lines: [hidden ? num(hidden, "secret project", "secret projects") : "Future projects", sur ? "Patreon first" : "Patreon only"], foot: "" };
  if (open && !secret.lines.length) secret.lines = ["Nothing locked right now"];

  // The progress rows: open projects. A picture of an earlier year shows what was finished in that year.
  const use = (open ? [...shown, ...sup] : shown).filter((p) => p.proj && (past ? p.proj.status === "done" && at(p)?.y === year : ["active", "planning", "hold"].includes(p.proj.status)));
  const types = [...TYPES, ...new Set(use.map((p) => p.proj!.category).filter((c) => !TYPES.includes(c)))];
  const rows = types.flatMap((type) => {
    const l = use.filter((p) => p.proj!.category === type).map((p) => p.proj!);
    if (!l.length) return [];
    const t = l.flatMap((x) => x.tasks.filter((k) => !k.parent)), has = (s: string) => l.some((x) => x.status === s);
    return [{ type: clean(type), info: past ? `${num(l.length, "project", "projects")} finished` : INFO[type] ?? "505th project", pct: past ? 100 : t.length ? Math.round((t.filter((k) => k.done).length / t.length) * 100) : 0, status: past ? ("done" as const) : has("active") ? ("now" as const) : has("planning") ? ("plan" as const) : ("hold" as const) }];
  });
  return { kind, year, updated: `${+today.slice(8, 10)} ${MONTHS[+today.slice(5, 7) - 1]} ${today.slice(0, 4)}`, quarters, secret, rows: rows.slice(0, MAX_ROWS), more: Math.max(0, rows.length - MAX_ROWS) };
}
const SAY = { now: "in progress", plan: "planned", hold: "on hold", done: "completed" };
/** The picture in words, for people who can't see it. */
export const inWords = (p: Pic) => [`505th Development Roadmap ${p.year}, ${p.kind === "patreon" ? "for Patreon" : "for everyone"}, updated ${p.updated}`, ...p.quarters.filter((q) => q.items.length).map((q) => `${q.name}: ${q.items.map((i) => (i.mark === "more" ? i.text : `${i.text} (${SAY[i.mark]})`)).join(", ")}`), `${p.secret.title}: ${[p.secret.when, ...p.secret.lines, p.secret.foot].filter(Boolean).join(", ")}`, ...p.rows.map((r) => `${r.type}: ${r.pct}% done, ${SAY[r.status]}`), ...(p.more ? [`${p.more} more types are not shown`] : [])].join(". ") + ".";
