import { TerminalDoc, connectDb } from "@505th/db";
import { listInvites } from "@/lib/projects/core";
import { can } from "@/lib/terminal/access";
import { sortAlerts, type AlertItem } from "./level-core";
import { KINDS, cleanPhonePrefs } from "./phone-prefs";

/**
 * ALERT CENTRE — shared by /api/hub/alerts (app) and /api/terminal/alerts (website). Only the signed-in person's own alerts.
 * "Needs an answer" comes from the real waiting items (same access rules and numbers as the menu), not from the alert list.
 */
type U = Record<string, any>;
export type AlertWho = { uid: string; role: string; access?: unknown };
export type Ask = { key: string; kind: "invite" | "ticket" | "bct"; title: string; body: string; at: string; projectId: string };
const MAX_UNREAD = 300, PAGE = 30;
const iso = (v: unknown) => { const d = v instanceof Date ? v : new Date(String(v ?? "")); return isNaN(+d) ? "" : d.toISOString(); };
const inbox = (uid: string) => ({ parent: `notifications/${uid}/items`, "data.muted": { $ne: true } });
const item = (d: U): AlertItem => { const x = (d.data ?? {}) as U; return { id: String(d.docId), type: String(x.type ?? ""), event: String(x.event ?? ""), title: String(x.title ?? "Alert"), body: String(x.body ?? ""), read: !!x.read, at: iso(x.createdAt), projectId: String(x.projectId ?? ""), noteId: String(x.noteId ?? ""), convId: String(x.convId ?? "") }; };

export async function alertCentre(w: AlertWho) {
  await connectDb();
  const has = (k: string) => can(w.role, w.access, k);
  const [unread, total, invites, tickets, recruits, me, phones] = await Promise.all([
    TerminalDoc.find({ ...inbox(w.uid), "data.read": { $ne: true } }, { docId: 1, data: 1 }).sort({ "data.createdAt": -1 }).limit(MAX_UNREAD).lean(),
    TerminalDoc.countDocuments({ ...inbox(w.uid), "data.read": { $ne: true } }),
    listInvites({ ...w, access: w.access }),
    has("tk") ? TerminalDoc.countDocuments({ parent: "tickets", "data.status": "open", "data.waiting": "staff" }) : 0,
    has("bct") ? TerminalDoc.countDocuments({ parent: "users", "data.status": "pending" }) : 0,
    TerminalDoc.findById(`users/${w.uid}`, { "data.phonePrefs": 1 }).lean(),
    TerminalDoc.countDocuments({ parent: "push_subs", "data.uid": w.uid }),
  ]);
  const ask: Ask[] = invites.map((i) => ({ key: `invite:${i.id}`, kind: "invite" as const, title: `${i.by} invited you to ${i.title}`, body: i.message ? `“${i.message}”` : `Project · as ${i.role}`, at: i.remindedISO || i.atISO, projectId: i.id }));
  if (tickets) ask.push({ key: "tickets", kind: "ticket", title: tickets === 1 ? "A ticket is waiting for a reply" : `${tickets} tickets are waiting for a reply`, body: "Tickets · any staff member can answer", at: "", projectId: "" });
  if (recruits) ask.push({ key: "bct", kind: "bct", title: recruits === 1 ? "A recruit is waiting for approval" : `${recruits} recruits are waiting for approval`, body: "BCT Approvals", at: "", projectId: "" });
  return { ask, ...sortAlerts(unread.map((d) => item(d as U)), new Set(invites.map((i) => i.id))), more: Math.max(0, total - unread.length),
    phone: { count: phones, ev: cleanPhonePrefs(((me as U | null)?.data?.phonePrefs ?? {}) as U).ev } };
}

/** Alerts you already read, newest first, 30 at a time. cursor = "<time>|<id>" of the last one shown. */
export async function earlierAlerts(w: AlertWho, cursor: string) {
  await connectDb();
  const [at, id] = cursor.split("|"), t = new Date(at || NaN);
  const from = isNaN(+t) || !id ? {} : { $or: [{ "data.createdAt": { $lt: t } }, { "data.createdAt": t, docId: { $lt: String(id) } }] };
  const docs = await TerminalDoc.find({ ...inbox(w.uid), "data.read": true, "data.createdAt": { $type: "date" }, ...from }, { docId: 1, data: 1 }).sort({ "data.createdAt": -1, docId: -1 }).limit(PAGE + 1).lean();
  const items = docs.slice(0, PAGE).map((d) => item(d as U)), last = items[items.length - 1];
  return { items, next: docs.length > PAGE && last ? `${last.at}|${last.id}` : null };
}

/** { ids } or { all } → mark as read · { phoneEv: { kind: on } } → phone switches (only those kinds change). */
export async function alertAction(w: AlertWho, b: U): Promise<{ ok?: true; error?: string }> {
  await connectDb();
  const parent = `notifications/${w.uid}/items`;
  if (b.phoneEv && typeof b.phoneEv === "object") {
    const set = Object.fromEntries(KINDS.filter((k) => typeof b.phoneEv[k] === "boolean").map((k) => [`data.phonePrefs.ev.${k}`, b.phoneEv[k] as boolean]));
    if (!Object.keys(set).length) return { error: "Nothing to save." };
    await TerminalDoc.updateOne({ _id: `users/${w.uid}` }, { $set: { ...set, updateTime: new Date() } });
    return { ok: true };
  }
  const ids = Array.isArray(b.ids) ? b.ids.map(String).filter((x: string) => /^[A-Za-z0-9_-]{1,64}$/.test(x)).slice(0, MAX_UNREAD) : [];
  if (b.all !== true && !ids.length) return { error: "Nothing to mark." };
  await TerminalDoc.updateMany(b.all === true ? { parent, "data.read": { $ne: true } } : { parent, docId: { $in: ids } }, { $set: { "data.read": true, updateTime: new Date() } });
  return { ok: true };
}
