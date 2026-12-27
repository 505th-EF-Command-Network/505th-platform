import { randomBytes } from "node:crypto";
import { TerminalDoc } from "@505th/db";
import { can } from "@/lib/terminal/access";
import { memberName, photoOf } from "@/lib/hub/members";
import { saveAlert } from "@/lib/notify";
import { storage } from "@/lib/net/core";
import { TYPES, cleanLink, notesClash, remindWait, setDone, viewFor } from "./view-core";
import { fromProject } from "@/lib/roadmap/picture-core";
import type { Stage } from "@/lib/roadmap/post-core";

/**
 * PROJECT TRACKER v4 (approved mock 2026-12-27) — shared by /api/hub/projects (app) and /api/terminal/projects (website).
 * One doc per project: projects_v2/<id>. Privacy: "private" (owner only) or "invite" (owner + accepted members).
 * Roles: owner (everything) · editor (tasks, images, notes, links, comments) · viewer (read + comment).
 * category = the project type (TYPES). Projects made before v4 keep "Mod" until the owner picks a type.
 * Stars are personal: project_stars/<uid>, so starring changes nothing for the others.
 * Alerts (🔔 Hub + Terminal, no Discord DMs): invited, invite accepted/declined, task assigned, @tagged, task overdue.
 * The old Kanban `projects` collection is left untouched; its tasks are copied once into a project called "General".
 */
type U = Record<string, any>;
export type Who = { uid: string; name: string; role: string; access: unknown; source: "hub" | "terminal" };
export type Member = { uid: string; role: "editor" | "viewer"; status: "active" | "pending"; invitedBy: string; atISO: string; message?: string; seenISO?: string; remindedISO?: string; joinedISO?: string };
export type Task = { id: string; title: string; done: boolean; doneAtISO?: string | null; assigneeUid: string; due: string; priority: "high" | "med" | "low"; parent: string | null; overdueSent?: boolean; createdBy: string };
export type Project = {
  title: string; description: string; cover: string; category: string; priority: "high" | "med" | "low"; status: "planning" | "active" | "hold" | "done" | "cancel"; deadline: string;
  privacy: "private" | "invite"; ownerUid: string; members: Member[]; tasks: Task[]; images: { url: string; name: string; by: string; atISO: string }[];
  comments: { id: string; uid: string; text: string; atISO: string }[]; activity: { atISO: string; icon: string; text: string }[]; createdAtISO: string; updatedAtISO: string; migrated?: boolean;
  /** v4. Older projects do not have these. cls = Arma class name (mods). */
  cls?: string; notes?: string; links?: { id: string; url: string; name: string; by: string }[];
};
export class ProjError extends Error { constructor(msg: string, public status = 400) { super(msg); } }

const P = "projects_v2", STARS = "project_stars";
const ID = /^[A-Za-z0-9_-]{1,64}$/;
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const STATUS: Record<string, string> = { planning: "PLANNING", active: "ACTIVE", hold: "ON HOLD", done: "DONE", cancel: "CANCELLED" };
const PRI = new Set(["high", "med", "low"]);
const IMG = /^https:\/\/res\.cloudinary\.com\/\S+$|^https:\/\/i\.ibb\.co\/\S+$/;
const autoId = () => Array.from(randomBytes(20), (b) => "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789"[b % 62]).join("");
const nowISO = () => new Date().toISOString();
const today = () => new Date().toLocaleDateString("en-CA", { timeZone: "Europe/London" });
const str = (v: unknown, max: number) => String(v ?? "").trim().slice(0, max);

const alert = (uid: string, event: string, projectId: string, title: string, body: string, taskId?: string) =>
  saveAlert(uid, { type: "project", event, projectId, ...(taskId ? { taskId } : {}), title, body });
/** The invite was answered, cancelled or the project is gone → its 🔔 alert is done everywhere (also makes the Hub reload its menu number). */
async function clearInvite(projectId: string, uid: string) {
  await TerminalDoc.updateMany({ parent: `notifications/${uid}/items`, "data.event": "project.invited", "data.projectId": projectId }, { $set: { "data.read": true, updateTime: new Date() } })
    .catch((e: Error) => console.error("[projects] invite alert not cleared:", e.message));
}
export type InviteItem = { id: string; title: string; category: string; by: string; role: "editor" | "viewer"; message: string; atISO: string; remindedISO: string };
/** Invites waiting for this person's answer, oldest first (invite card + menu number). Only what the card shows — no project data. */
export async function listInvites(w: Pick<Who, "uid" | "role" | "access">): Promise<InviteItem[]> {
  if (!can(w.role, w.access, "proj")) return [];
  const docs = await TerminalDoc.find({ parent: P, "data.privacy": "invite", "data.members": { $elemMatch: { uid: w.uid, status: "pending" } } }, { docId: 1, "data.title": 1, "data.category": 1, "data.members": 1 }).lean();
  if (!docs.length) return [];
  const mine = docs.map((d) => { const p = (d as U).data as Project; return { id: String(d.docId), p, m: p.members.find((x) => x.uid === w.uid && x.status === "pending")! }; }).filter((x) => x.m);
  const us = await TerminalDoc.find({ parent: "users", docId: { $in: [...new Set(mine.map((x) => x.m.invitedBy))] } }, { docId: 1, "data.firstName": 1, "data.lastName": 1, "data.callsign": 1, "data.rank": 1 }).lean();
  const names = new Map(us.map((u) => [String(u.docId), memberName(((u as U).data ?? {}) as U)]));
  return mine.map(({ id, p, m }) => ({ id, title: p.title, category: p.category, by: names.get(m.invitedBy) || "Someone", role: m.role, message: m.message ?? "", atISO: m.atISO, remindedISO: m.remindedISO ?? "" }))
    .sort((a, b) => a.atISO.localeCompare(b.atISO));
}
/** The invite card was shown to this person → the sender sees "Seen". Doesn't count as a change to the project. */
async function markSeen(w: Who, id: string, inviteAt: unknown) {
  if (!ID.test(id)) throw new ProjError("Bad request.");
  await TerminalDoc.updateOne({ _id: `${P}/${id}`, "data.privacy": "invite", "data.members": { $elemMatch: { uid: w.uid, status: "pending", seenISO: { $exists: false }, ...(inviteAt ? { atISO: String(inviteAt) } : {}) } } }, { $set: { "data.members.$.seenISO": nowISO(), updateTime: new Date() } });
  return { ok: true, msg: "Seen" };
}
async function audit(w: Who, action: string, details: string) {
  const id = autoId(), now = new Date();
  await TerminalDoc.create({ _id: `audit_logs/${id}`, parent: "audit_logs", docId: id, createTime: now, updateTime: now,
    data: { section: "workspace", action, details, uid: w.uid, by: w.name, role: w.role, source: w.source, createdAt: now, createdAtISO: now.toISOString() } }).catch(() => {});
}

/** Who can see / change what. */
export function roleIn(p: Project, uid: string): "owner" | "editor" | "viewer" | "pending" | null {
  if (p.ownerUid === uid) return "owner";
  if (p.privacy === "private") return null;
  const m = p.members.find((x) => x.uid === uid);
  return !m ? null : m.status === "pending" ? "pending" : m.role;
}
const canSee = (r: string | null) => r === "owner" || r === "editor" || r === "viewer";
const canEdit = (r: string | null) => r === "owner" || r === "editor";

async function people() {
  // Only the fields we need — full member records (all their history) made this slow.
  const F = ["firstName", "lastName", "callsign", "rank", "role", "access", "cmdGrant", "status", "suspended", "platoon", "photoUrl", "photoURL", "discordAvatarUrl"];
  const us = await TerminalDoc.find({ parent: "users" }, { docId: 1, ...Object.fromEntries(F.map((f) => [`data.${f}`, 1])) }).lean();
  return us.map((d) => ({ id: String(d.docId), ...(((d as U).data ?? {}) as U) }) as U)
    .filter((u) => u.status !== "pending" && u.status !== "denied" && u.suspended !== true && can(String(u.role ?? ""), u.access, "proj"));
}

/** Copy the old Kanban tasks into one "General" project, once. */
async function migrate(w: Who) {
  if (await TerminalDoc.exists({ parent: P })) return;
  const old = (await TerminalDoc.find({ parent: "projects" }, { docId: 1, data: 1 }).lean()).map((d) => ({ id: String(d.docId), ...((d.data ?? {}) as U) }) as U);
  if (!old.length) return;
  const uids = [...new Set(old.flatMap((t) => [t.assigneeUid, t.createdBy]).filter((x) => typeof x === "string" && x && x !== w.uid))] as string[];
  const p: Project = { title: "General", description: "Tasks from the old Project Tracker.", cover: "", category: "Other", priority: "med", status: "active", deadline: "", privacy: "invite",
    ownerUid: w.uid, members: uids.map((uid) => ({ uid, role: "editor", status: "active", invitedBy: w.uid, atISO: nowISO() })),
    tasks: old.map((t) => ({ id: t.id, title: str(t.title, 200) || "Task", done: t.status === "done", doneAtISO: t.status === "done" ? (t.doneAt || null) : null, assigneeUid: t.assigneeUid || "", due: DAY.test(t.due) ? t.due : "",
      priority: PRI.has(t.priority) ? t.priority : "med", parent: null, createdBy: t.createdBy || w.uid })),
    images: [], comments: [], activity: [{ atISO: nowISO(), icon: "📦", text: `${old.length} tasks moved from the old tracker` }], createdAtISO: nowISO(), updatedAtISO: nowISO(), migrated: true };
  const id = autoId(), now = new Date();
  await TerminalDoc.create({ _id: `${P}/${id}`, parent: P, docId: id, createTime: now, updateTime: now, data: p });
}

/** The roadmap point as people see it: this project fills its stage and date. An older Hub doesn't know the list "all". */
type Road = { id: string; title: string; list: string; when: string; stage: string; version: string; canDelete: boolean };
const roadOf = (r: Road | undefined, p: Project, v4: boolean): Road | null => { if (!r) return null; const { stage, when } = fromProject({ stage: r.stage as Stage, when: r.when }, p); return { ...r, stage, when, list: r.list === "all" && !v4 ? "sup" : r.list }; };

/** GET: the projects you own, are in, or are invited to + the people you can invite. v4 = the app or page knows the status "cancel" (older Hubs stop working on it, so they get "hold"). */
export async function listProjects(w: Who, v4 = false) {
  if (!can(w.role, w.access, "proj")) throw new ProjError("You don't have Projects access.", 403);
  await migrate(w);
  const [docs, ppl, mine] = await Promise.all([
    TerminalDoc.find({ parent: P, $or: [{ "data.ownerUid": w.uid }, { "data.privacy": "invite", "data.members.uid": w.uid }] }, { docId: 1, data: 1, updateTime: 1 }).lean(),
    people(),
    TerminalDoc.findById(`${STARS}/${w.uid}`, { data: 1 }).lean(),
  ]);
  const stars = new Set<string>(((mine as U | null)?.data as U | undefined)?.ids ?? []);
  // "On the roadmap" box: only for staff with Roadmap access, only for projects they are in.
  const road = can(w.role, w.access, "road"), at = new Map<string, Road>();
  if (road && docs.length) for (const r of await TerminalDoc.find({ parent: "roadmap", "data.proj": { $in: docs.map((d) => String(d.docId)) } }, { docId: 1, "data.title": 1, "data.list": 1, "data.when": 1, "data.proj": 1, "data.stage": 1, "data.createdBy": 1, updateTime: 1 }).lean()) {
    const x = ((r as U).data ?? {}) as U;
    at.set(String(x.proj), { id: String(r.docId), title: String(x.title ?? ""), list: String(x.list ?? "staff"), when: String(x.when ?? ""), stage: String(x.stage ?? "later"), version: (r as U).updateTime ? new Date((r as U).updateTime).toISOString() : "", canDelete: w.role === "commander" || w.role === "developer" || x.createdBy === w.uid });
  }
  const t = today();
  const out = [];
  for (const d of docs) {
    const p = d.data as Project;
    // Overdue alerts, once per task (checked whenever someone opens Projects).
    const late = p.status === "done" || p.status === "cancel" ? [] : p.tasks.filter((x) => !x.done && x.due && x.due < t && !x.overdueSent && x.assigneeUid && canSee(roleIn(p, x.assigneeUid))); // nobody gets news of a project they can't open
    if (late.length) {
      // Claim the task by its id first (its place in the list can change), so two people opening Projects together send one alert.
      const mark = (x: Task, from: boolean) => TerminalDoc.updateOne({ _id: `${P}/${d.docId}`, "data.tasks": { $elemMatch: { id: x.id, done: false, due: x.due, assigneeUid: x.assigneeUid, overdueSent: from ? true : { $ne: true } } } }, { $set: { "data.tasks.$.overdueSent": !from, updateTime: new Date() } });
      for (const x of late) {
        if (!(await mark(x, false)).modifiedCount) continue;
        if (!(await alert(x.assigneeUid, "project.overdue", String(d.docId), "⚠ Task overdue", `"${x.title}" in ${p.title} was due ${x.due}.`, x.id))) await mark(x, true); // not saved → try again next time
      }
    }
    out.push({ id: String(d.docId), ...viewFor(p, w.uid), ...(p.status === "cancel" && !v4 ? { status: "hold" } : {}), star: stars.has(String(d.docId)), myRole: roleIn(p, w.uid), road: canSee(roleIn(p, w.uid)) ? roadOf(at.get(String(d.docId)), p, v4) : null, version: (d as U).updateTime ? new Date((d as U).updateTime).toISOString() : "" });
  }
  out.sort((a, b) => b.updatedAtISO.localeCompare(a.updatedAtISO));
  return {
    me: w.uid, categories: TYPES, road,
    projects: out,
    people: ppl.map((u) => ({ uid: u.id, name: memberName(u), platoon: u.platoon || "", photo: photoOf(u) })).sort((a, b) => a.name.localeCompare(b.name)),
  };
}

/** Read-modify-write one project with an updateTime guard (retries once if two people saved at the same moment). */
async function change(id: string, fn: (p: Project) => Promise<string | void> | string | void) {
  if (!ID.test(id)) throw new ProjError("Bad request.");
  for (let i = 0; i < 3; i++) {
    const d = await TerminalDoc.findById(`${P}/${id}`, { data: 1, updateTime: 1 }).lean();
    if (!d) throw new ProjError("Project not found.", 404);
    const p = JSON.parse(JSON.stringify(d.data)) as Project;
    const msg = await fn(p);
    p.updatedAtISO = nowISO();
    p.activity = p.activity.slice(-60);
    const r = await TerminalDoc.updateOne({ _id: `${P}/${id}`, updateTime: (d as U).updateTime }, { $set: { data: p, updateTime: new Date() } });
    if (r.modifiedCount) return { p, msg: msg || "Saved" };
  }
  throw new ProjError("Someone else saved at the same time — try again.", 409);
}

function cleanTask(b: U, p: Project, memberOk: (uid: string) => boolean): Partial<Task> {
  const t: Partial<Task> = {};
  if ("title" in b) { t.title = str(b.title, 200); if (!t.title) throw new ProjError("Give the task a title."); }
  if ("assigneeUid" in b) { const a = str(b.assigneeUid, 64); if (a && !memberOk(a)) throw new ProjError("You can only assign people in the team."); t.assigneeUid = a; }
  if ("due" in b) { const v = str(b.due, 10); if (v && !DAY.test(v)) throw new ProjError("Bad due date."); t.due = v; t.overdueSent = false; }
  if ("priority" in b) { if (!PRI.has(b.priority)) throw new ProjError("Bad priority."); t.priority = b.priority; }
  if ("parent" in b) { const v = b.parent ? str(b.parent, 64) : null; if (v && !p.tasks.some((x) => x.id === v && !x.parent)) throw new ProjError("Bad parent task."); t.parent = v; }
  return t;
}

/** POST actions. Returns { ok, msg, id? }. v4 = see listProjects. */
export async function projectAction(w: Who, b: U, v4 = false) {
  if (!can(w.role, w.access, "proj")) throw new ProjError("You don't have Projects access.", 403);
  const action = String(b?.action ?? "");
  const ppl = new Map((await people()).map((u) => [u.id, u]));
  const nameOf = (uid: string) => (ppl.get(uid) ? memberName(ppl.get(uid)!) : "Someone");
  /** Send one alert; if it can't be saved, the person who did the action is told. */
  const tell = async (...a: Parameters<typeof alert>) => { if (!(await alert(...a))) return `Saved, but the alert to ${nameOf(a[0])} didn't send. Message them yourself.`; };
  const act = (p: Project, icon: string, text: string) => p.activity.push({ atISO: nowISO(), icon, text });

  if (action === "create") {
    const title = str(b.title, 80);
    if (!title) throw new ProjError("Give the project a name.");
    const p: Project = { title, description: str(b.description, 5000), cover: IMG.test(String(b.cover ?? "")) ? String(b.cover) : "", category: TYPES.includes(b.category) ? b.category : "Other",
      priority: PRI.has(b.priority) ? b.priority : "med", status: Object.hasOwn(STATUS, String(b.status)) ? b.status : "planning", deadline: DAY.test(String(b.deadline ?? "")) ? String(b.deadline) : "",
      privacy: b.privacy === "private" ? "private" : "invite", ownerUid: w.uid, members: [], tasks: [], images: [], comments: [],
      activity: [{ atISO: nowISO(), icon: "✦", text: `${w.name} created the project` }], createdAtISO: nowISO(), updatedAtISO: nowISO() };
    const id = autoId(), now = new Date();
    await TerminalDoc.create({ _id: `${P}/${id}`, parent: P, docId: id, createTime: now, updateTime: now, data: p });
    await audit(w, "PROJECT CREATED", `${title} — via ${w.source}`);
    return { ok: true, id, msg: "Project created" };
  }

  if (action === "closed") return closedSizes(w);
  if (action === "closed.delete") return deleteClosed(w, b);

  const id = String(b.id ?? "");
  if (action === "invite.seen") return markSeen(w, id, b.inviteAt);
  if (action === "star") {
    if (!ID.test(id)) throw new ProjError("Bad request.");
    const d = await TerminalDoc.findById(`${P}/${id}`, { data: 1 }).lean();
    if (!d || !canSee(roleIn((d as U).data as Project, w.uid))) throw new ProjError("Project not found.", 404);
    const now = new Date();
    await TerminalDoc.updateOne({ _id: `${STARS}/${w.uid}` }, { [b.on === true ? "$addToSet" : "$pull"]: { "data.ids": id }, $set: { updateTime: now }, $setOnInsert: { parent: STARS, docId: w.uid, createTime: now } }, { upsert: true });
    return { ok: true, msg: b.on === true ? "Starred" : "Star removed" };
  }
  let after: (() => Promise<string | void>) | null = null;
  const res = await change(id, async (p) => {
    after = null; // change() can run this again after a save clash — forget the first try's alert
    const r = roleIn(p, w.uid);
    if (!r) throw new ProjError("Project not found.", 404);
    const owner = r === "owner";
    const memberOk = (uid: string) => uid === p.ownerUid || p.members.some((m) => m.uid === uid && m.status === "active");
    const need = (ok: boolean, m = "Only the owner can do that.") => { if (!ok) throw new ProjError(m, 403); };
    const task = (tid: unknown) => { const t = p.tasks.find((x) => x.id === tid); if (!t) throw new ProjError("Task not found.", 404); return t; };

    switch (action) {
      case "respond": {
        need(r === "pending", "No invite to answer.");
        const m = p.members.find((x) => x.uid === w.uid)!;
        // The card says which invite it shows; it may have been cancelled and sent again with another role. (Older apps don't send this.)
        if (b.inviteAt && b.inviteAt !== m.atISO) throw new ProjError("This invite was replaced by a new one. Open the new invite to answer.", 409);
        if (b.accept === true) { m.status = "active"; m.joinedISO = nowISO(); act(p, "👥", `${w.name} joined the team`); }
        else { p.members = p.members.filter((x) => x.uid !== w.uid); act(p, "✕", `${w.name} declined the invite`); }
        after = async () => { await clearInvite(id, w.uid); return tell(p.ownerUid, b.accept === true ? "project.joined" : "project.declined", id, b.accept === true ? "✓ Invite accepted" : "✕ Invite declined", `${w.name} ${b.accept === true ? "joined" : "declined"} ${p.title}.`); };
        return b.accept === true ? "You joined the project" : "Invite declined";
      }
      case "update": {
        need(owner);
        if ("title" in b) { const t = str(b.title, 80); if (!t) throw new ProjError("Give the project a name."); p.title = t; }
        if ("description" in b) p.description = str(b.description, 5000);
        if ("cover" in b) { const c = String(b.cover ?? ""); if (c && !IMG.test(c)) throw new ProjError("Upload the cover image first."); p.cover = c; }
        if ("category" in b && TYPES.includes(b.category)) p.category = b.category;
        if ("priority" in b && PRI.has(b.priority)) p.priority = b.priority;
        // An older Hub shows Cancelled as On hold and sends that back with every save: keep Cancelled.
        if ("status" in b && Object.hasOwn(STATUS, String(b.status)) && (v4 || p.status !== "cancel" || b.status !== "hold")) { if (p.status !== b.status) act(p, "◆", `${w.name} set status to ${STATUS[b.status]}`); p.status = b.status; }
        if ("cls" in b) p.cls = str(b.cls, 60);
        if ("deadline" in b) { const v = str(b.deadline, 10); if (v && !DAY.test(v)) throw new ProjError("Bad deadline."); p.deadline = v; }
        if ("privacy" in b) { p.privacy = b.privacy === "private" ? "private" : "invite"; }
        return "Project saved";
      }
      case "invite": {
        need(owner);
        const list = (Array.isArray(b.invites) ? b.invites : []).slice(0, 20) as U[];
        if (!list.length) throw new ProjError("Pick someone to invite.");
        if (p.privacy === "private") p.privacy = "invite";
        const sent: string[] = [];
        for (const x of list) {
          const uid = str(x.uid, 64);
          if (!ppl.has(uid) || uid === p.ownerUid || p.members.some((m) => m.uid === uid)) continue;
          p.members.push({ uid, role: x.role === "viewer" ? "viewer" : "editor", status: "pending", invitedBy: w.uid, atISO: nowISO(), message: str(b.message, 300) || undefined });
          sent.push(uid);
        }
        if (!sent.length) throw new ProjError("They're already in the team.");
        act(p, "👥", `${w.name} invited ${sent.map(nameOf).join(", ")}`);
        const msg = str(b.message, 300);
        after = async () => {
          const failed: string[] = [];
          for (const uid of sent) if (!(await alert(uid, "project.invited", id, "👥 Project invite", `${w.name} invited you to ${p.title}.${msg ? ` “${msg}”` : ""} Open Projects to accept.`))) failed.push(nameOf(uid));
          if (failed.length) return `Invite saved, but the alert to ${failed.join(", ")} didn't send. Message them yourself.`;
        };
        return `${sent.length} invite${sent.length === 1 ? "" : "s"} sent`;
      }
      case "invite.remind": {
        need(owner);
        const m = p.members.find((x) => x.uid === b.uid && x.status === "pending");
        if (!m) throw new ProjError("They already answered this invite.", 404);
        if (b.inviteAt && b.inviteAt !== m.atISO) throw new ProjError("This invite was replaced by a newer one. Check the team list again.", 409);
        if (p.privacy !== "invite") throw new ProjError("This project is private now. Set it to Invite only first.");
        const wait = remindWait(m);
        if (wait) throw new ProjError(`You can remind them again in ${wait} min.`);
        m.remindedISO = nowISO();
        act(p, "🔔", `${w.name} reminded ${nameOf(m.uid)} about the invite`);
        // The old alert is done; the new one goes to the Hub, website and phone, and the invite card shows again.
        after = async () => { await clearInvite(id, m.uid); return tell(m.uid, "project.invited", id, "👥 Reminder: project invite", `${w.name} is waiting for your answer about ${p.title}. Open Projects to accept.`); };
        return "Reminder sent";
      }
      case "invite.cancel": {
        need(owner);
        const m = p.members.find((x) => x.uid === b.uid);
        if (!m) throw new ProjError("This invite is already gone.", 404);
        if (m.status !== "pending") throw new ProjError(`${nameOf(m.uid)} already joined. To take them out, choose REMOVE in the team list.`, 409);
        if (b.inviteAt && b.inviteAt !== m.atISO) throw new ProjError("This invite was replaced by a newer one. Check the team list again.", 409);
        p.members = p.members.filter((x) => x.uid !== m.uid);
        act(p, "✕", `${w.name} cancelled the invite to ${nameOf(m.uid)}`);
        after = () => clearInvite(id, m.uid);
        return "Invite cancelled";
      }
      case "member": {
        need(owner);
        const m = p.members.find((x) => x.uid === b.uid);
        if (!m) throw new ProjError("Not in the team.", 404);
        if (b.remove === true) {
          p.members = p.members.filter((x) => x.uid !== m.uid);
          p.tasks.forEach((t) => { if (t.assigneeUid === m.uid) t.assigneeUid = ""; });
          if (m.status === "pending") { // Hub 0.4.26 and older cancel this way
            act(p, "✕", `${w.name} cancelled the invite to ${nameOf(m.uid)}`);
            after = () => clearInvite(id, m.uid);
            return "Invite cancelled";
          }
          act(p, "➖", `${w.name} removed ${nameOf(m.uid)}`);
          return "Removed from the team";
        }
        m.role = b.role === "viewer" ? "viewer" : "editor";
        return "Role changed";
      }
      case "transfer": {
        need(owner);
        const m = p.members.find((x) => x.uid === b.uid && x.status === "active");
        if (!m) throw new ProjError("Pick an active team member.");
        p.members = p.members.filter((x) => x.uid !== m.uid);
        p.members.push({ uid: p.ownerUid, role: "editor", status: "active", invitedBy: m.uid, atISO: nowISO() });
        p.ownerUid = m.uid;
        act(p, "★", `${w.name} handed ownership to ${nameOf(m.uid)}`);
        after = () => tell(m.uid, "project.owner", id, "★ You own a project now", `${w.name} handed ${p.title} to you.`);
        return "Ownership handed over";
      }
      case "leave": {
        need(!owner && r !== "pending", "The owner can't leave — hand it over first.");
        p.members = p.members.filter((x) => x.uid !== w.uid);
        p.tasks.forEach((t) => { if (t.assigneeUid === w.uid) t.assigneeUid = ""; });
        act(p, "➖", `${w.name} left the team`);
        return "You left the project";
      }
      case "task.add": {
        need(canEdit(r), "Viewers can't add tasks.");
        if (p.tasks.length >= 300) throw new ProjError("This project has 300 tasks — that's the limit.");
        const t = cleanTask({ priority: "med", ...b, title: b.title ?? "" }, p, memberOk);
        const nt: Task = { id: autoId(), title: t.title!, done: false, doneAtISO: null, assigneeUid: t.assigneeUid ?? "", due: t.due ?? "", priority: t.priority ?? "med", parent: t.parent ?? null, createdBy: w.uid };
        p.tasks.push(nt);
        if (nt.parent) setDone(p.tasks, nt.id, false, nowISO()); // a new sub-task opens a finished main task again
        act(p, "＋", `${w.name} added "${nt.title}"`);
        if (nt.assigneeUid && nt.assigneeUid !== w.uid && canSee(roleIn(p, nt.assigneeUid))) after = () => tell(nt.assigneeUid, "project.assigned", id, "☑ Task for you", `${w.name} gave you "${nt.title}" in ${p.title}${nt.due ? ` — due ${nt.due}` : ""}.`, nt.id);
        return "Task added";
      }
      case "task.update": {
        need(canEdit(r), "Viewers can't change tasks.");
        const t = task(b.taskId);
        const before = t.assigneeUid;
        const c = cleanTask(b.patch ?? {}, p, memberOk);
        if (c.parent && (c.parent === t.id || p.tasks.some((x) => x.parent === t.id))) throw new ProjError("Only one level of sub-tasks.");
        Object.assign(t, c);
        if (c.parent && !t.done) setDone(p.tasks, t.id, false, nowISO()); // an open sub-task opens its main task
        if (typeof b.patch?.done === "boolean" && b.patch.done !== t.done) {
          setDone(p.tasks, t.id, b.patch.done, nowISO());
          act(p, t.done ? "✓" : "↺", `${w.name} ${t.done ? "finished" : "reopened"} "${t.title}"`);
        }
        if (t.assigneeUid && t.assigneeUid !== before && t.assigneeUid !== w.uid && canSee(roleIn(p, t.assigneeUid))) after = () => tell(t.assigneeUid, "project.assigned", id, "☑ Task for you", `${w.name} gave you "${t.title}" in ${p.title}${t.due ? ` — due ${t.due}` : ""}.`, t.id);
        return "Task saved";
      }
      case "task.delete": {
        need(canEdit(r), "Viewers can't delete tasks.");
        const t = task(b.taskId);
        p.tasks = p.tasks.filter((x) => x.id !== t.id && x.parent !== t.id);
        act(p, "🗑", `${w.name} deleted "${t.title}"`);
        return "Task deleted";
      }
      case "task.reorder": {
        need(canEdit(r), "Viewers can't reorder.");
        const order = (Array.isArray(b.order) ? b.order : []).map(String);
        const pos = new Map(order.map((x, i) => [x, i]));
        p.tasks.sort((a, c) => (pos.get(a.id) ?? 1e9) - (pos.get(c.id) ?? 1e9));
        return "Order saved";
      }
      case "notes": {
        need(canEdit(r), "Viewers can't change the notes.");
        // was = the notes this person started from, so two people can't overwrite each other.
        if (notesClash(p.notes, b.was, b.notes)) throw new ProjError("Someone else changed the notes. Copy your text, then press Undo to see the new notes.", 409);
        p.notes = String(b.notes ?? "").slice(0, 5000);
        return "Notes saved";
      }
      case "link.add": {
        need(canEdit(r), "Viewers can't add links.");
        const url = cleanLink(str(b.url, 500));
        if (!url) throw new ProjError("That is not a link.");
        p.links ??= [];
        if (p.links.length >= 30) throw new ProjError("30 links is the limit for one project.");
        if (p.links.some((l) => l.url === url)) throw new ProjError("This link is already there.");
        p.links.push({ id: autoId(), url, name: str(b.name, 80), by: w.uid });
        act(p, "🔗", `${w.name} added a link`);
        return "Link added";
      }
      case "link.remove": {
        need(canEdit(r), "Viewers can't remove links.");
        p.links = (p.links ?? []).filter((l) => l.id !== b.linkId);
        return "Link removed";
      }
      case "image.add": {
        need(canEdit(r), "Viewers can't add images.");
        const urls = (Array.isArray(b.urls) ? b.urls : [b.url]).map(String).filter((u) => IMG.test(u)).slice(0, 20);
        if (!urls.length) throw new ProjError("Upload the image first.");
        if (p.images.length + urls.length > 60) throw new ProjError("60 images is the limit for one project.");
        for (const u of urls) p.images.push({ url: u, name: str(b.name, 120), by: w.uid, atISO: nowISO() });
        if (!p.cover) p.cover = urls[0]!;
        act(p, "🖼", `${w.name} added ${urls.length} image${urls.length === 1 ? "" : "s"}`);
        return "Images added";
      }
      case "image.remove": {
        need(canEdit(r), "Viewers can't remove images.");
        p.images = p.images.filter((x) => x.url !== b.url);
        if (p.cover === b.url) p.cover = p.images[0]?.url ?? "";
        return "Image removed";
      }
      case "comment": {
        need(r !== "pending", "Accept the invite first.");
        const text = str(b.text, 2000);
        if (!text) throw new ProjError("Write something first.");
        p.comments.push({ id: autoId(), uid: w.uid, text, atISO: nowISO() });
        p.comments = p.comments.slice(-200);
        const tagged = [...new Set((Array.isArray(b.mentions) ? b.mentions : []).map(String))].filter((u) => u !== w.uid && canSee(roleIn(p, u))).slice(0, 20);
        if (tagged.length) after = async () => {
          const failed: string[] = [];
          for (const u of tagged) if (!(await alert(u, "project.mentioned", id, "💬 You were tagged", `${w.name} in ${p.title}: “${text.slice(0, 120)}”`))) failed.push(nameOf(u));
          if (failed.length) return `Comment posted, but the alert to ${failed.join(", ")} didn't send. Message them yourself.`;
        };
        return "Comment posted";
      }
      case "comment.delete": {
        const c = p.comments.find((x) => x.id === b.commentId);
        if (!c) throw new ProjError("Comment not found.", 404);
        need(owner || c.uid === w.uid, "You can only delete your own comments.");
        p.comments = p.comments.filter((x) => x.id !== c.id);
        return "Comment deleted";
      }
      default: throw new ProjError("Unknown action.");
    }
  });
  const note = after ? await (after as () => Promise<string | void>)() : undefined;
  return { ok: true, msg: note || res.msg, ...(note ? { warn: true } : {}) }; // warn = saved, but someone wasn't alerted: always show it
}

/**
 * Deletes one project, exactly as it is now: when someone saves at the same time, it looks again (may = the rules, checked each time).
 * 1. Its roadmap point gets a note (`gone`): the stage and date from the project, and the type of a finished one, so the pictures don't change. The note does
 *    nothing while the project is there, so a stop halfway shows nothing wrong (roadmap/load.ts reads it).
 * 2. The project goes. 3. The note becomes the point's own text and the link goes, or the point is deleted, but only with the rules of the Roadmap. A cancelled
 *    one goes to Staff only: it was hidden, and it must not come out now. Then the open invites and the stars.
 */
async function removeProject(w: Who, id: string, may: (p: Project) => boolean, keep: boolean): Promise<{ p: Project; stay: number; odd: boolean } | null> {
  for (let i = 0; i < 3; i++) {
    const d = (await TerminalDoc.findById(`${P}/${id}`, { data: 1, updateTime: 1 }).lean()) as U | null, p = d?.data as Project | undefined;
    if (!p || !may(p)) return null;
    const pts = { parent: "roadmap", "data.proj": id }, l = (await TerminalDoc.find(pts, { data: 1 }).lean()) as U[];
    const notes = l.map((r) => {
      const old = { stage: r.data.stage as Stage, when: String(r.data.when ?? "") }, { off, stage, when } = fromProject(old, p);
      // Only what the project changes, so a date that someone types in the point right now is not lost.
      return { off, type: p.status === "done" && p.privacy !== "private" ? p.category : "", ...(stage !== old.stage ? { stage } : {}), ...(when !== old.when ? { when } : {}) };
    });
    for (const [n, r] of l.entries()) await TerminalDoc.updateOne({ _id: r._id, "data.proj": id }, { $set: { "data.gone": notes[n] } });
    if (!(await TerminalDoc.deleteOne({ _id: `${P}/${id}`, updateTime: d!.updateTime })).deletedCount) continue;
    let stay = 0, odd = false;
    try {
      const road = can(w.role, w.access, "road"), boss = w.role === "commander" || w.role === "developer";
      for (const [n, r] of l.entries()) {
        const { off, ...own } = notes[n]!;
        if (!keep && road && (boss || r.data.createdBy === w.uid)) await TerminalDoc.deleteOne({ _id: r._id, "data.proj": id });
        else { if (!keep) stay++; await TerminalDoc.updateOne({ _id: r._id, "data.proj": id }, { $set: { "data.proj": "", ...Object.fromEntries(Object.entries(own).map(([k, v]) => [`data.${k}`, v])), ...(off ? { "data.list": "staff", "data.reveal": "" } : {}), updateTime: new Date() }, $unset: { "data.gone": 1 } }); }
      }
      for (const m of p.members) if (m.status === "pending") await clearInvite(id, m.uid);
      await TerminalDoc.updateMany({ parent: STARS, "data.ids": id }, { $pull: { "data.ids": id } });
    } catch (e) { odd = true; console.error("[projects] clean-up after delete:", e); }
    return { p, stay, odd };
  }
  throw new ProjError("Someone else saved at the same time — try again.", 409);
}

/** Delete — owner only. The roadmap point stays as it is. */
export async function deleteProject(w: Who, id: string) {
  if (!ID.test(id)) throw new ProjError("Bad request.");
  const r = await removeProject(w, id, (p) => {
    if (roleIn(p, w.uid) === null) throw new ProjError("Project not found.", 404);
    if (p.ownerUid !== w.uid) throw new ProjError("Only the owner can delete the project.", 403);
    return true;
  }, true);
  if (!r) throw new ProjError("Project not found.", 404);
  await audit(w, "PROJECT DELETED", `${r.p.title} — via ${w.source}`);
  return { ok: true, msg: "Project deleted" };
}

const CLOSED = { $in: ["done", "cancel"] };
/** Your own finished and cancelled projects: how much database space each one takes, and the whole database. */
async function closedSizes(w: Who) {
  const l = (await TerminalDoc.aggregate([{ $match: { parent: P, "data.ownerUid": w.uid, "data.status": CLOSED } }, { $project: { docId: 1, bytes: { $bsonSize: "$$ROOT" } } }])) as { docId: string; bytes: number }[];
  return { ok: true, sizes: Object.fromEntries(l.map((x) => [x.docId, x.bytes])), storage: await storage() };
}
/** Delete many at once: only your own, and only while they are Done or Cancelled. */
async function deleteClosed(w: Who, b: U) {
  const ids = [...new Set((Array.isArray(b.ids) ? b.ids : []).map(String))].filter((x) => ID.test(x));
  if (!ids.length) throw new ProjError("Pick at least one project.");
  if (ids.length > 200) throw new ProjError("Pick up to 200 projects at a time.");
  const gone: string[] = [], names: string[] = [], bad: string[] = []; let stay = 0, odd = false;
  const one = async (id: string) => {
    const r = await removeProject(w, id, (p) => p.ownerUid === w.uid && (p.status === "done" || p.status === "cancel"), b.keep !== false).catch(() => null); // one that fails must not stop the rest
    if (!r) return void bad.push(id);
    gone.push(id); names.push(r.p.title); stay += r.stay; odd ||= r.odd;
  };
  for (let i = 0; i < ids.length; i += 10) await Promise.all(ids.slice(i, i + 10).map(one));
  if (!gone.length) throw new ProjError("Nothing deleted. These projects are not finished, not yours, or someone just changed them.", 409);
  await audit(w, "PROJECTS DELETED", `${gone.length} finished: ${names.join(", ")}`.slice(0, 480));
  const more = [bad.length ? `${bad.length} not deleted: not finished any more, not yours, or just changed.` : "", stay ? `${stay} Roadmap point${stay === 1 ? "" : "s"} stayed: only the person who added a point can delete it.` : "", odd ? "Something was left behind. Check the Roadmap." : ""].filter(Boolean);
  return { ok: true, ids: gone, warn: more.length > 0, msg: [`${gone.length} project${gone.length === 1 ? "" : "s"} deleted${more.length ? "." : ""}`, ...more].join(" ") };
}
