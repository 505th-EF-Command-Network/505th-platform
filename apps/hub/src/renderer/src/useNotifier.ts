import { useEffect, useRef } from "react";
import type { NotifyEvent, Overview, Summary } from "../../preload/api";
import { alertKind, fire, hasHeld, heldFor, quietNow, settingsNow, takeHeld } from "./settings";
import { openAlert } from "./openItem";

const ICON: Record<string, string> = { message: "💬", tag: "@", ticket: "🎫", bct: "✚", op: "⚑", project: "☷", invite: "👥", note: "📝", rank: "★" };
const atMs = (v: unknown) => Date.parse(typeof v === "string" ? v : String((v as { $date?: string } | null)?.$date ?? ""));

/**
 * Watches the data the app already loads and pops up desktop notifications for what's NEW since it started:
 * new unread alerts (🔔), more tickets waiting, more recruits waiting, and your ops starting soon.
 * Nothing is fired for what was already there when the app opened — except invites: they wait for your answer, so the Hub
 * reminds you once when it starts. Clicking a card opens the exact project / note.
 */
export function useNotifier(sum: Summary | null, ov: Overview | null, onPage: (p: string) => void) {
  const seen = useRef<Set<string> | null>(null);
  const counts = useRef<{ tickets: number; bct: number } | null>(null);
  const opsDone = useRef(new Set<string>());
  const pages = useRef(new Map<string, string>());
  const items = useRef(new Map<string, Summary["alerts"][number]>());
  const started = useRef(Date.now());
  const reminded = useRef(false);
  const last = useRef({ sum, ov }); last.current = { sum, ov };

  // Alerts held by do not disturb belong to the signed-in person (this runs before anything below can fire).
  const uid = sum?.me.uid ?? "";
  useEffect(() => { heldFor(uid); }, [uid]);
  useEffect(() => () => heldFor(""), []);

  // 🔔 alerts
  useEffect(() => {
    if (!sum) return;
    const unread = sum.alerts.filter((a) => !a.read);
    void window.cn.notify.unread(unread.filter((a) => settingsNow().notify.ev[alertKind(a)].bell).length);
    if (!seen.current) { seen.current = new Set(sum.alerts.map((a) => a.id)); return; }
    for (const a of unread) {
      if (seen.current.has(a.id)) continue;
      seen.current.add(a.id);
      if (atMs(a.at) < started.current - 600_000) continue; // an old unread one that only now fits in the list — not news
      const k = alertKind(a);
      const id = `alert:${a.id}`;
      items.current.set(id, a);
      if (k === "staff") { pages.current.set(`${id}#msg`, "panel-msg2"); fire(k, { id, title: a.title, body: a.body, icon: a.title.startsWith("🌐") ? "🌐" : "🖥", actions: [{ id: "open", label: "VIEW STAFF" }, { id: "msg", label: "MESSAGE" }] }); continue; }
      fire(k, { id, title: a.title, body: a.body, icon: ICON[k], urgent: k === "message" || k === "invite", actions: [{ id: "open", label: "OPEN" }, { id: "read", label: "MARK READ" }] });
    }
  }, [sum]);

  // 👥 invites that came while the Hub was closed: one reminder at start (after your settings are loaded).
  useEffect(() => {
    if (!sum || !ov || reminded.current) return;
    reminded.current = true;
    const inv = sum.alerts.filter((a) => !a.read && alertKind(a) === "invite");
    if (!inv.length) return;
    const a = inv[0]!, one = inv.length === 1;
    const id = one ? `alert:${a.id}` : "invites";
    if (one) items.current.set(id, a); else pages.current.set(id, inv.some((x) => x.projectId) ? "panel-projects" : "panel-notes");
    fire("invite", { id, title: one ? a.title : `${inv.length} invites waiting for you`, body: one ? a.body : "Projects and notes people shared with you.", icon: "👥", actions: [{ id: "open", label: "OPEN" }] });
  }, [sum, ov]);

  // ☾ Do not disturb ended → one summary of the pop-ups it stopped (not the ones you already read or answered).
  useEffect(() => {
    const check = () => {
      const { sum: s, ov: o } = last.current;
      if (!s || !o || !hasHeld() || quietNow(settingsNow())) return;
      const n = settingsNow().notify, list: { k: NotifyEvent; title: string }[] = [];
      // title "" = too old to be in the list: it counts, but has no name to show
      const add = (k: NotifyEvent, title: string) => void list.push({ k, title });
      const full = s.alerts.filter((a) => !a.read).length >= 100; // the list stops at 100 unread: then "not in the list" doesn't mean read
      const many = (c: number, one: string) => `${c} ${one}${c === 1 ? "" : "s"} waiting`;
      for (const [id, kind] of takeHeld().reverse()) {
        if (id === "tickets") { if (o.counts.tickets) add("ticket", many(o.counts.tickets, "ticket")); }
        else if (id === "bct") { if (o.counts.bct) add("bct", many(o.counts.bct, "recruit")); }
        else if (id === "invites") { const c = s.alerts.filter((a) => !a.read && alertKind(a) === "invite").length; if (c) add("invite", many(c, "invite")); }
        else if (id.startsWith("op:")) add("op", `Earlier: ${s.ops.find((x) => `op:${x.id}` === id)?.title ?? "an event you signed up for"} was about to start`);
        else { const a = s.alerts.find((x) => `alert:${x.id}` === id); if (a ? !a.read : full) { add(kind, a?.title ?? ""); } } // not in the list any more = read
      }
      if (!list.length) return;
      // The pop-up only names alerts that may pop up; the flash is for alerts that may flash.
      const pops = list.filter((x) => n.ev[x.k].popup).map((x) => x.title), flash = list.some((x) => n.ev[x.k].flash), pop = pops.length > 0, names = pops.filter(Boolean);
      const c = pop ? pops.length : list.length;
      pages.current.set("quiet", "panel-alerts");
      fire("rank", { id: "quiet", title: `${c} alert${c === 1 ? "" : "s"} while do not disturb was on`, body: n.preview && names.length ? names.slice(0, 2).join(" · ") : "Open the Hub to read them.", icon: "🔔", urgent: flash, actions: [{ id: "open", label: "OPEN" }] },
        { popup: n.popup && pop, windows: n.windows && pop, taskbar: n.taskbar && flash, edge: n.edge && flash, sound: false });
    };
    const t = setInterval(check, 15_000);
    return () => clearInterval(t);
  }, []);

  // 🎫 tickets / ✚ recruits waiting (counts going up)
  useEffect(() => {
    if (!ov) return;
    const c = { tickets: ov.counts.tickets, bct: ov.counts.bct };
    const was = counts.current;
    counts.current = c;
    if (!was) return;
    if (c.tickets > was.tickets) { pages.current.set("tickets", "panel-tickets"); fire("ticket", { id: "tickets", title: "🎫 Ticket waiting on staff", body: `${c.tickets} ticket${c.tickets === 1 ? "" : "s"} waiting for a reply.`, icon: "🎫", actions: [{ id: "open", label: "OPEN TICKETS" }] }); }
    if (c.bct > was.bct) { pages.current.set("bct", "panel-register"); fire("bct", { id: "bct", title: "✚ Recruit waiting for BCT", body: `${c.bct} recruit${c.bct === 1 ? "" : "s"} waiting for approval.`, icon: "✚", actions: [{ id: "open", label: "OPEN BCT" }] }); }
  }, [ov]);

  // ⚑ your op starting soon (checked every 30 s)
  useEffect(() => {
    if (!sum) return;
    const check = () => {
      const mins = settingsNow().notify.opMins;
      for (const op of sum.ops) {
        if (!op.myChoice || opsDone.current.has(op.id)) continue;
        const left = (Date.parse(op.startAtISO) - Date.now()) / 60000;
        if (left <= 0 || left > mins) continue;
        opsDone.current.add(op.id);
        const id = `op:${op.id}`;
        pages.current.set(id, "panel-events");
        fire("op", { id, title: `${op.title} starts in ${Math.ceil(left)} min`, body: `You're signed up · ${op.signedUp} attending`, icon: "⚑", color: "#f59e0b", urgent: true, actions: [{ id: "open", label: "VIEW EVENT" }] });
      }
    };
    check();
    const t = setInterval(check, 30_000);
    return () => clearInterval(t);
  }, [sum]);

  // Card buttons
  useEffect(() => window.cn.notify.onAction(({ id, action }) => {
    if (action === "read" && id.startsWith("alert:")) { void window.cn.hub.readAlerts({ ids: [id.slice(6)] }); return; }
    const a = action === "msg" ? undefined : items.current.get(id);
    if (a) { void window.cn.hub.readAlerts({ ids: [a.id] }); openAlert(a, onPage); return; }
    const pg = pages.current.get(action === "msg" ? `${id}#msg` : id);
    if (pg) onPage(pg);
  }), [onPage]);
}
