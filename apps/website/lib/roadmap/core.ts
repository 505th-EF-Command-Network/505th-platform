import { randomBytes } from "node:crypto";
import { TerminalDoc, connectDb } from "@505th/db";
import { can } from "@/lib/terminal/access";
import { memberName } from "@/lib/hub/members";
import { roleIn, type Project } from "@/lib/projects/core";
import { build, iso, rows, sha, toPost } from "./load";
import { publicText, tooLong, type List, type Point, type Stage } from "./post-core";

/**
 * WORKSPACE → ROADMAP (approved mock 2026-12-22) — shared by /api/hub/roadmap (app) and /api/terminal/roadmap (website).
 * One doc per point: roadmap/<id>. Staff with "Roadmap" access add and edit points.
 * Only Commander + Developer: move a point to Supporters (now or on a date) and send updates to #patreon-net.
 * Updates go through Cortana (job roadmap.post). She builds the post again from the live points and refuses if it differs from the preview.
 */
type U = Record<string, any>;
export type RoadWho = { uid: string; name: string; role: string; access?: unknown; source: "hub" | "terminal" };
export class RoadError extends Error { constructor(msg: string, public status = 400) { super(msg); } }

const P = "roadmap", MAX = 100;
const ID = /^[A-Za-z0-9_-]{1,64}$/;
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const IMG = /^https:\/\/res\.cloudinary\.com\/[^\s"'<>]+$/;
const autoId = () => Array.from(randomBytes(20), (b) => "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789"[b % 62]).join("");
const nowISO = () => new Date().toISOString();
const str = (v: unknown, max: number) => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, max);
/** Today in unit time (PST). */
const unitDay = () => new Date().toLocaleDateString("en-CA", { timeZone: "America/Los_Angeles" });
export const isBoss = (role: string) => role === "commander" || role === "developer";
const mustBoss = (w: RoadWho, what: string) => { if (!isBoss(w.role)) throw new RoadError(`Only Commander and Developer can ${what}.`, 403); };

async function audit(w: RoadWho, action: string, details: string) {
  const id = autoId(), now = new Date();
  await TerminalDoc.create({ _id: `audit_logs/${id}`, parent: "audit_logs", docId: id, createTime: now, updateTime: now,
    data: { section: "workspace", action, details, uid: w.uid, by: w.name, role: w.role, source: w.source, createdAt: now, createdAtISO: now.toISOString() } }).catch(() => {});
}
const guard = (w: RoadWho) => { if (!can(w.role, w.access, "road")) throw new RoadError("You don't have Roadmap access.", 403); };

export async function listRoadmap(w: RoadWho) {
  guard(w);
  await connectDb();
  const canProj = can(w.role, w.access, "proj");
  const [rs, mine, us] = await Promise.all([
    rows(),
    canProj ? TerminalDoc.find({ parent: "projects_v2", $or: [{ "data.ownerUid": w.uid }, { "data.privacy": "invite", "data.members": { $elemMatch: { uid: w.uid, status: "active" } } }] }, { docId: 1, "data.title": 1 }).lean() : [],
    TerminalDoc.find({ parent: "users" }, { docId: 1, "data.firstName": 1, "data.lastName": 1, "data.callsign": 1, "data.rank": 1 }).lean(),
  ]);
  const names = new Map(us.map((u) => [String(u.docId), memberName(((u as U).data ?? {}) as U)]));
  return {
    boss: isBoss(w.role), today: unitDay(),
    projects: mine.map((d) => ({ id: String(d.docId), title: String((d as U).data?.title ?? "Project") })).sort((a, b) => a.title.localeCompare(b.title)),
    points: rs.map((r) => ({ id: r.id, version: r.version, title: r.p.title, when: r.p.when, stage: r.p.stage, list: r.p.list, bullets: r.p.bullets, images: r.p.images, proj: r.p.proj, tease: r.p.tease, reveal: r.p.reveal, pct: r.pct,
      // A project you aren't in: you only see that one is linked, not its name.
      projName: !r.p.proj ? "" : r.proj && canProj && ["owner", "editor", "viewer"].includes(String(roleIn(r.proj as unknown as Project, w.uid))) ? r.proj.title : r.proj ? "Linked project" : "Deleted project",
      canDelete: isBoss(w.role) || r.p.createdBy === w.uid, updatedBy: names.get(r.p.updatedBy) ?? "", updatedAtISO: r.p.updatedAtISO,
      post: r.p.list !== "sup" ? "" : !r.p.sentHash ? "new" : r.p.sentHash === sha(publicText(toPost(r))) ? "sent" : "changed" })),
  };
}

const STAGE = new Set<Stage>(["done", "now", "next", "later"]), LIST = new Set<List>(["staff", "surprise", "sup"]);
function clean(b: U) {
  const title = str(b.title, 80);
  if (!title) throw new RoadError("Give the point a name.");
  if (!STAGE.has(b.stage)) throw new RoadError("Pick a stage.");
  if (!LIST.has(b.list)) throw new RoadError("Pick a list.");
  const reveal = b.list === "surprise" ? str(b.reveal, 10) : "";
  if (reveal && (!DAY.test(reveal) || isNaN(Date.parse(reveal)) || new Date(reveal).toISOString().slice(0, 10) !== reveal)) throw new RoadError("Bad reveal date.");
  const images = (Array.isArray(b.images) ? b.images : []).map(String);
  if (images.length > 6) throw new RoadError("A point can have up to 6 pictures.");
  if (images.some((u) => !IMG.test(u))) throw new RoadError("Upload the picture again.");
  const bullets = (Array.isArray(b.bullets) ? b.bullets : []).map((x: U) => ({ text: str(x?.text, 160), done: x?.done === true })).filter((x) => x.text);
  if (bullets.length > 20) throw new RoadError("A point can have up to 20 bullet points.");
  return { title, when: str(b.when, 24), stage: b.stage as Stage, list: b.list as List, bullets, images: [...new Set(images)], proj: ID.test(String(b.proj ?? "")) ? String(b.proj) : "", tease: b.tease !== false, reveal };
}

/** You can only link a project you are in. */
async function mayLink(w: RoadWho, proj: string) {
  if (!proj) return;
  const pr = (await TerminalDoc.findById(`projects_v2/${proj}`, { data: 1 }).lean() as U | null)?.data as Project | undefined;
  if (!pr || !can(w.role, w.access, "proj") || !["owner", "editor", "viewer"].includes(String(roleIn(pr, w.uid)))) throw new RoadError("You can only link a project you are in.", 403);
}

export async function roadmapAction(w: RoadWho, b: U): Promise<U> {
  guard(w);
  await connectDb();
  const action = String(b.action ?? "");
  if (action === "preview" || action === "send") return updatePost(w, b, action === "send");

  if (action === "create") {
    const rs = await rows();
    if (rs.length >= MAX) throw new RoadError(`The roadmap is full (${MAX} points). Delete old ones first.`);
    // from = text of a point that someone deleted while you were writing in it.
    const from = b.from && typeof b.from === "object" ? clean({ ...b.from, list: "staff", reveal: "" }) : null;
    if (from?.proj) await mayLink(w, from.proj).catch(() => { from.proj = ""; });
    const id = autoId(), now = new Date();
    // Always starts on Staff only, so nothing leaks by mistake.
    const p: Point = { title: str(b.title, 80) || "New point", when: "", stage: "later", list: "staff", order: Math.max(0, ...rs.map((r) => r.p.order)) + 1, bullets: [], images: [], proj: "", tease: true, reveal: "", ...from, createdBy: w.uid, createdAtISO: nowISO(), updatedBy: w.uid, updatedAtISO: nowISO() };
    await TerminalDoc.create({ _id: `${P}/${id}`, parent: P, docId: id, createTime: now, updateTime: now, data: p });
    await audit(w, "ROADMAP POINT ADDED", p.title);
    return { ok: true, id, msg: "Point added. Only staff can see it." };
  }

  const id = String(b.id ?? "");
  if (!ID.test(id)) throw new RoadError("Bad request.");
  if (action === "move") {
    // Put it between its new neighbours. One small write on one point, so two people moving points can't undo each other.
    const rs = await rows(), me = rs.find((r) => r.id === id);
    if (!me) throw new RoadError("Point not found.", 404);
    const o = rs.filter((r) => r.p.stage === me.p.stage).map((r) => r.p.order), i = rs.filter((r) => r.p.stage === me.p.stage).indexOf(me), dir = b.dir === "earlier" ? -1 : 1;
    const next = o[i + dir];
    if (next === undefined) return { ok: true, msg: "Already at the end of this stage" };
    const after = o[i + 2 * dir];
    // order isn't part of a point's text, so it doesn't change the version (someone editing keeps their work).
    await TerminalDoc.updateOne({ _id: `${P}/${id}` }, { $set: { "data.order": after === undefined ? next + dir : (next + after) / 2 } });
    return { ok: true, msg: "Moved" };
  }
  const d = await TerminalDoc.findById(`${P}/${id}`, { data: 1, updateTime: 1 }).lean();
  if (!d) throw new RoadError("This point was deleted.", 404);
  const old = (d as U).data as Point;
  if (action === "delete") {
    if (!isBoss(w.role) && old.createdBy !== w.uid) throw new RoadError("Only the person who added it, Commander or Developer can delete it.", 403);
    if (iso((d as U).updateTime) !== String(b.version ?? "") || !(await TerminalDoc.deleteOne({ _id: `${P}/${id}`, updateTime: (d as U).updateTime })).deletedCount) throw new RoadError("Someone else changed this point. Look at the new version before you delete it.", 409);
    await audit(w, "ROADMAP POINT DELETED", old.title);
    return { ok: true, msg: "Point deleted" };
  }
  if (action !== "save") throw new RoadError("Unknown action.");
  const n = clean(b);
  if (n.list === "sup" && old.list !== "sup") mustBoss(w, "show a point to supporters");
  if (n.reveal !== old.reveal && n.reveal) { mustBoss(w, "set a reveal date"); if (n.reveal <= unitDay()) throw new RoadError("Pick a reveal date after today, or use Reveal now."); }
  if (n.proj !== old.proj) await mayLink(w, n.proj);
  // A reveal date was approved for the text of that day. Other staff may edit, but then the date must be set again.
  const changed = (["title", "when", "stage", "bullets", "images", "proj"] as const).some((k) => JSON.stringify(n[k]) !== JSON.stringify(old[k]));
  const dropped = !!n.reveal && changed && !isBoss(w.role);
  if (dropped) n.reveal = "";
  const set = Object.fromEntries(Object.entries({ ...n, updatedBy: w.uid, updatedAtISO: nowISO() }).map(([k, v]) => [`data.${k}`, v]));
  // Saves only on top of the version you opened, so two people can't overwrite each other.
  const saved = new Date();
  const r = iso((d as U).updateTime) === String(b.version ?? "") && (await TerminalDoc.updateOne({ _id: `${P}/${id}`, updateTime: (d as U).updateTime }, { $set: { ...set, updateTime: saved } })).modifiedCount;
  if (!r) throw new RoadError("Someone else changed this point. Copy your text, press Undo changes, then add it again.", 409);
  if (n.list !== old.list) await audit(w, n.list === "sup" ? "ROADMAP POINT REVEALED" : "ROADMAP LIST CHANGED", `${n.title}: ${old.list} → ${n.list}`);
  else await audit(w, "ROADMAP POINT SAVED", n.title);
  const out = { saved: n, version: saved.toISOString() }; // the page goes on from exactly this version
  if (dropped) return { ok: true, ...out, warn: true, msg: "Saved. The reveal date was removed because the point changed. Commander or Developer must set it again." };
  return { ok: true, ...out, msg: n.list === "sup" && old.list !== "sup" ? "Revealed. Supporters see it when you send the next update." : "Saved" };
}

/** preview → what Cortana would post · send → Cortana posts it, if it is still the same as the preview (hash). */
async function updatePost(w: RoadWho, b: U, send: boolean): Promise<U> {
  mustBoss(w, "send updates");
  const post = b.post === true;
  const ask = { ids: post ? [...new Set((Array.isArray(b.ids) ? b.ids : []).map(String))] : [], message: post ? String(b.message ?? "").trim().slice(0, 1500) : "", post, ping: post && b.ping === true, pin: b.pin === true };
  const x = await build(ask);
  if (x.missing) throw new RoadError("One of these points is not on the Supporters list any more. Check the list again.", 409);
  if (tooLong(x.update)) throw new RoadError("Too long for one Discord post. Pick fewer points or write a shorter message.");
  if (tooLong(x.pinned)) throw new RoadError("The pinned roadmap is too long for one Discord post. Use fewer or shorter bullet points, or untick the pinned post.");
  if (!send) return { ok: true, update: x.update, pinned: x.pinned, hash: x.hash };

  if (!ask.post && !ask.pin) throw new RoadError("Pick where to send it.");
  if (ask.post && !ask.ids.length) throw new RoadError("Pick at least one point.");
  if (ask.pin && !x.sup) throw new RoadError("There are no points on the Supporters list.");
  if (x.hash !== b.hash) throw new RoadError("The roadmap changed since the preview. Check the new preview, then send.", 409);
  // One job per update text, for everybody and whatever the options are: the same update can't be sent twice.
  const job = ask.post ? `road_u_${x.updateHash}` : `road_p_${x.pinnedHash}`, _id = `bot_jobs/${job}`, now = new Date();
  // The text itself is kept apart: other staff can read jobs, but not roadmap_state.
  const ref = autoId(), until = new Date(+now + 3600_000).toISOString(), payload = { ref, untilISO: until };
  await TerminalDoc.create({ _id: `roadmap_state/${ref}`, parent: "roadmap_state", docId: ref, createTime: now, updateTime: now, data: { ...ask, updateHash: x.updateHash, pinnedHash: x.pinnedHash } });
  let queued = false;
  try {
    await TerminalDoc.create({ _id, parent: "bot_jobs", docId: job, createTime: now, updateTime: now, data: { type: "roadmap.post", status: "pending", attempts: 0, requestedBy: w.uid, createdAtISO: now.toISOString(), payload } });
    queued = true;
  } catch (e) {
    if ((e as { code?: number }).code !== 11000) throw e;
    const again = { $set: { "data.status": "pending", "data.attempts": 0, "data.requestedBy": w.uid, "data.createdAtISO": now.toISOString(), "data.payload": payload, createTime: now, updateTime: now }, $unset: { "data.error": 1, "data.result": 1, "data.runAtISO": 1 } };
    // It failed before → try again. data.step stays: it tells Cortana if that post may already be in Discord.
    // Only the pinned post → that one is edited, so doing it again is always safe.
    queued = !!(await TerminalDoc.updateOne({ _id, "data.status": ask.post ? "failed" : { $in: ["failed", "done"] } }, again)).modifiedCount;
  }
  if (!queued) {
    await TerminalDoc.deleteOne({ _id: `roadmap_state/${ref}` });
    if (ask.post && await TerminalDoc.exists({ _id, "data.status": "done" })) throw new RoadError("This update was already sent. To send it again, change the message.", 409);
    await TerminalDoc.updateOne({ _id, "data.status": "pending" }, { $set: { "data.payload.untilISO": until } }); // still waiting for Cortana: give it another hour
  }
  if (queued) await audit(w, "ROADMAP UPDATE SENT", `#patreon-net · ${[ask.post ? `${ask.ids.length} points` : "", ask.pin ? "pinned post" : "", ask.ping ? "ping ONI" : ""].filter(Boolean).join(" · ")}`);
  for (const end = Date.now() + 17_000; Date.now() < end;) {
    await new Promise((r) => setTimeout(r, 1000));
    const j = ((await TerminalDoc.findById(_id, { data: 1 }).lean()) as U | null)?.data as U | undefined;
    if (j?.status === "failed") throw new RoadError(String(j.error || "Cortana could not post it."), 409);
    if (j?.status === "done") return { ok: true, warn: !!j.result?.warn, msg: j.result?.warn || "Sent to #patreon-net", url: j.result?.url || "" };
  }
  return { ok: true, warn: true, msg: "Cortana has not answered yet. If Cortana is back within 1 hour, this is sent by itself. You don't need to send it again." };
}
