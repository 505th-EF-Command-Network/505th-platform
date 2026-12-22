/** Phone alert rules without the database (tested in push-core.test.ts). */
export type PushKind = "message" | "invite" | "tag" | "op" | "event" | "ticket" | "bct" | "project" | "rank" | "note" | "net" | "staff" | "test";

/** Which phone-alert switch an alert belongs to (same idea as the Hub's alertKind). event is exact; older alerts are matched by their words. */
export function kindOf(type: string, title: string, event = ""): PushKind {
  if (event === "project.invited" || event === "note.shared") return "invite";
  if (event === "project.mentioned") return "tag";
  if (event.startsWith("project.") || event.startsWith("roadmap.")) return "project";
  const t = `${type} ${title}`.toLowerCase();
  if (type === "test") return "test";
  if (type === "staff_online") return "staff";
  if (/tagged|mention/.test(t)) return "tag";
  if (/message|\bdm\b|chat/.test(type)) return "message";
  if (/ticket/.test(t)) return "ticket";
  if (/note|reminder/.test(t)) return "note";
  if (/offline|outage|down\b|network status/.test(t)) return "net";
  if (/project|task/.test(t)) return "project";
  if (/bct|recruit|register/.test(t)) return "bct";
  if (/starting|op\b.*soon|in \d+ min/.test(t)) return "op";
  if (/event|rsvp|operation/.test(t)) return "event";
  return "rank";
}

/** Time now ("HH:MM") in a time zone; unknown zone → UK. */
export function hm(tz: string, now = new Date()) {
  const f = (z: string) => now.toLocaleTimeString("en-GB", { timeZone: z, hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
  try { return f(tz || "Europe/London"); } catch { return f("Europe/London"); }
}
/** Quiet time, in the person's own time zone. */
export function inQuiet(p: { quiet?: string; from?: string; to?: string }, tz: string, now = new Date()) {
  if (!p.quiet || p.quiet === "off") return false;
  const [a, b] = p.quiet === "night" ? ["23:00", "08:00"] : [String(p.from || "23:00"), String(p.to || "08:00")];
  const n = hm(tz, now);
  return a! <= b! ? n >= a! && n < b! : n >= a! || n < b!;
}

const LINK: Record<string, string> = { message: "/terminal#panel-msg2", invite: "/terminal#panel-projects", tag: "/terminal", op: "/terminal#panel-events", event: "/terminal#panel-events", ticket: "/terminal#panel-tickets",
  bct: "/terminal#panel-register", project: "/terminal#panel-projects", rank: "/profile", note: "/terminal#panel-notes", net: "/terminal#panel-network", staff: "/terminal", test: "/profile?tab=phone" };
const ID = /^[A-Za-z0-9_-]{1,64}$/;
/** Page to open when the phone alert is tapped: the exact project or note when we know it (read by nav-v2.js). */
export function linkOf(kind: PushKind, n: { projectId?: unknown; noteId?: unknown; event?: unknown }) {
  if (String(n.event ?? "").startsWith("roadmap.")) return "/terminal#panel-roadmap";
  if (ID.test(String(n.projectId ?? ""))) return `/terminal#panel-projects/${n.projectId}`;
  if (ID.test(String(n.noteId ?? ""))) return `/terminal#panel-notes/${n.noteId}`;
  return LINK[kind] ?? "/terminal";
}

/** "Show alert text" off → no names or details on the lock screen. null = nothing to hide. */
export function hidden(kind: PushKind): { title: string; body: string } | null {
  const body = "Open the 505th app to read it.";
  return kind === "message" ? { title: "New message", body } : kind === "invite" ? { title: "New invite", body } : kind === "note" ? { title: "Note reminder", body }
    : kind === "tag" ? { title: "You were tagged", body } : kind === "project" ? { title: "Project alert", body } : null;
}

/** One message for everything that came in quiet time. titles = newest first; preview off → only the number. */
export function heldSummary(titles: string[], preview: boolean) {
  const n = titles.length;
  return { title: `${n} alert${n === 1 ? "" : "s"} from your quiet time`, body: preview ? titles.slice(0, 3).join("\n") + (n > 3 ? `\n+ ${n - 3} more` : "") : "Open the 505th app to read them." };
}
