/**
 * ALERT CENTRE rules (approved mock 2026-12-22). Pure (no database), tested in level-core.test.ts.
 *   ask = needs an answer (invites, tickets, recruits) — built from the real waiting items, so it stays until it is answered
 *   you = for you (tasks, tags, messages, rank, events, answers to your invites …) — clears when you open it
 *   fyi = good to know (staff online, network) — the same kind is joined into one line
 * The level follows the alert KIND, so the switches per level always control the alerts you see in it. One exception: a note
 * someone shared uses the "invite" switch, but needs no answer, so it is listed under "for you".
 */
export type Kind = "message" | "invite" | "tag" | "op" | "event" | "ticket" | "bct" | "project" | "rank" | "note" | "net" | "staff" | "test";
export type Level = "you" | "fyi";
export type AlertItem = { id: string; type: string; event: string; title: string; body: string; read: boolean; at: string; projectId: string; noteId: string; convId: string };
export type AlertGroup = { key: string; title: string; at: string; items: AlertItem[] };

export function kindOf(type: string, title: string, event = ""): Kind {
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

const groupKey = (a: AlertItem): string | null => {
  const k = kindOf(a.type, a.title, a.event);
  return k === "staff" || k === "net" || k === "test" ? k : null;
};
export const levelOf = (a: AlertItem): Level => (groupKey(a) ? "fyi" : "you");

const MANY: Record<string, (n: number) => string> = {
  staff: (n) => `Staff came online ${n} times`, net: (n) => `${n} network status alerts`, test: (n) => `${n} test alerts`,
};
/** Unread alerts → "for you" (one by one) and "good to know" (joined by kind). Newest first. Invites still waiting are left out: they are in "needs an answer". */
export function sortAlerts(list: AlertItem[], waitingProjects: ReadonlySet<string>) {
  const you: AlertItem[] = [], by = new Map<string, AlertItem[]>();
  for (const a of [...list].sort((x, y) => y.at.localeCompare(x.at))) {
    if (a.event === "project.invited" && waitingProjects.has(a.projectId)) continue;
    const g = groupKey(a);
    if (!g) you.push(a); else by.set(g, [...(by.get(g) ?? []), a]);
  }
  const fyi: AlertGroup[] = [...by].map(([key, items]) => ({ key, title: items.length === 1 ? items[0]!.title : MANY[key]!(items.length), at: items[0]!.at, items }));
  return { you, fyi };
}
