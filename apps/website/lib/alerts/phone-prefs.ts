/** Phone alert choices (users/<uid>.phonePrefs) — one set of rules for the profile page (/api/me/push) and the Alert Centre. */
type U = Record<string, any>;
export const KINDS = ["message", "invite", "tag", "op", "event", "ticket", "bct", "project", "rank", "note", "net", "staff"] as const;
const DEF_EV: Record<string, boolean> = { message: true, invite: true, tag: true, op: true, event: false, ticket: true, bct: false, project: false, rank: true, note: true, net: true, staff: true };
const hhmm = (v: unknown, d: string) => (typeof v === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(v) ? v : d);
const bool = (v: unknown, d: boolean) => (typeof v === "boolean" ? v : d);
/** A real time zone name ("America/Los_Angeles") or "". Quiet time uses it. */
export const zone = (v: unknown) => { if (typeof v !== "string" || !v || v.length > 60) return ""; try { new Intl.DateTimeFormat("en-GB", { timeZone: v }); return v; } catch { return ""; } };
export function cleanPhonePrefs(b: U = {}) {
  const ev = (b.ev ?? {}) as U;
  return { ev: Object.fromEntries(KINDS.map((k) => [k, bool(ev[k], DEF_EV[k]!)])) as Record<string, boolean>, quiet: ["off", "night", "custom"].includes(b.quiet) ? b.quiet : "night",
    from: hhmm(b.from, "23:00"), to: hhmm(b.to, "08:00"), letOps: bool(b.letOps, true), preview: bool(b.preview, true), badge: bool(b.badge, true), skipHub: bool(b.skipHub, true), tz: zone(b.tz) };
}
