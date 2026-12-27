import { randomBytes } from "node:crypto";
import { TerminalDoc, connectDb } from "@505th/db";
import { can } from "@/lib/terminal/access";
import { memberName } from "@/lib/hub/members";
import { roleIn, type Project } from "@/lib/projects/core";
import { build, iso, picHash, rows, sha, toPic, toPost, unitDay, type Ask } from "./load";
import { drawPicture } from "./picture";
import { buildPicture, fromProject, inWords, pictureYear, quarterOf } from "./picture-core";
import { forSup, publicText, tooLong, type List, type Point, type Stage } from "./post-core";

/**
 * WORKSPACE → ROADMAP (approved mock 2026-12-22) — shared by /api/hub/roadmap (app) and /api/terminal/roadmap (website).
 * One doc per point: roadmap/<id>. Staff with "Roadmap" access add and edit points.
 * Only Commander + Developer: show a point to Patreon or everyone (now or on a date) and send updates to #patreon-net and #announcements.
 * A linked project fills stage and date of its point. The Roadmap picture is made here: picture-core.ts (rules) + picture.ts (drawing).
 * Updates go through Cortana (job roadmap.post). She builds the post again from the live points and refuses if it differs from the preview.
 */
type U = Record<string, any>;
export type RoadWho = { uid: string; name: string; role: string; access?: unknown; source: "hub" | "terminal" };
export class RoadError extends Error { constructor(msg: string, public status = 400) { super(msg); } }

const P = "roadmap", MAX = 200;
const ID = /^[A-Za-z0-9_-]{1,64}$/;
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const IMG = /^https:\/\/res\.cloudinary\.com\/[^\s"'<>]+$/;
const autoId = () => Array.from(randomBytes(20), (b) => "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789"[b % 62]).join("");
const nowISO = () => new Date().toISOString();
const str = (v: unknown, max: number) => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, max);
export const isBoss = (role: string) => role === "commander" || role === "developer";
const mustBoss = (w: RoadWho, what: string) => { if (!isBoss(w.role)) throw new RoadError(`Only Commander and Developer can ${what}.`, 403); };

async function audit(w: RoadWho, action: string, details: string) {
  const id = autoId(), now = new Date();
  await TerminalDoc.create({ _id: `audit_logs/${id}`, parent: "audit_logs", docId: id, createTime: now, updateTime: now,
    data: { section: "workspace", action, details, uid: w.uid, by: w.name, role: w.role, source: w.source, createdAt: now, createdAtISO: now.toISOString() } }).catch(() => {});
}
const guard = (w: RoadWho) => { if (!can(w.role, w.access, "road")) throw new RoadError("You don't have Roadmap access.", 403); };

/** v2 = the app or page knows the list "all" (Hub 0.6.0). Older ones stop working on it, so they get "sup". */
export async function listRoadmap(w: RoadWho, v2 = false) {
  guard(w);
  await connectDb();
  const canProj = can(w.role, w.access, "proj");
  const [rs, mine, us] = await Promise.all([
    rows(),
    canProj ? TerminalDoc.find({ parent: "projects_v2", "data.privacy": { $ne: "private" }, $or: [{ "data.ownerUid": w.uid }, { "data.members": { $elemMatch: { uid: w.uid, status: "active", role: { $ne: "viewer" } } } }] }, { docId: 1, "data.title": 1 }).lean() : [],
    TerminalDoc.find({ parent: "users" }, { docId: 1, "data.firstName": 1, "data.lastName": 1, "data.callsign": 1, "data.rank": 1 }).lean(),
  ]);
  const names = new Map(us.map((u) => [String(u.docId), memberName(((u as U).data ?? {}) as U)]));
  return {
    boss: isBoss(w.role), today: unitDay(), year: pictureYear(unitDay()),
    projects: mine.map((d) => ({ id: String(d.docId), title: String((d as U).data?.title ?? "Project") })).sort((a, b) => a.title.localeCompare(b.title)),
    points: rs.map((r) => ({ id: r.id, version: r.version, title: r.p.title, when: r.p.when, stage: r.p.stage, list: r.p.list === "all" && !v2 ? "sup" : r.p.list, bullets: r.p.bullets, images: r.p.images, proj: r.p.proj, tease: r.p.tease, reveal: r.p.reveal, pct: r.pct,
      // off = its project is cancelled · byProj = the project fills the stage (1) or the stage and the date (2) · q = the quarter it is in, "2027-1" · rev = changes when the project changes something in the picture
      off: r.off, byProj: !r.proj || r.proj.privacy === "private" ? 0 : r.proj.deadline ? 2 : 1, q: ((x) => (x ? `${x.y}-${x.q}` : ""))(quarterOf(r.p.when)), rev: r.proj ? sha(JSON.stringify(toPic(r).proj)).slice(0, 8) : "",
      // A project you aren't in: you only see that one is linked, not its name.
      projName: !r.p.proj ? "" : r.proj && canProj && ["owner", "editor", "viewer"].includes(String(roleIn(r.proj as unknown as Project, w.uid))) ? r.proj.title : r.proj ? "Linked project" : "Deleted project",
      canDelete: isBoss(w.role) || r.p.createdBy === w.uid, updatedBy: names.get(r.p.updatedBy) ?? "", updatedAtISO: r.p.updatedAtISO,
      post: !forSup(r.p.list) ? "" : !r.p.sentHash ? "new" : r.p.sentHash === sha(publicText(toPost(r))) ? "sent" : "changed" })),
  };
}

const STAGE = new Set<Stage>(["done", "now", "next", "later"]), LIST = new Set<List>(["staff", "surprise", "sup", "all"]);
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

/** You can only link a project you own or edit, and a project has one point. id = the point that gets the link. */
async function mayLink(w: RoadWho, proj: string, id = "") {
  if (!proj) return;
  const pr = (await TerminalDoc.findById(`projects_v2/${proj}`, { data: 1 }).lean() as U | null)?.data as Project | undefined;
  if (!pr || !can(w.role, w.access, "proj") || !["owner", "editor"].includes(String(roleIn(pr, w.uid)))) throw new RoadError("You can only link a project you own or edit.", 403);
  if (pr.privacy === "private") throw new RoadError("A private project can't be on the roadmap. Change who sees it first.");
  if (await hasPoint(proj, id)) throw new RoadError("This project is already on the roadmap.", 409);
}
/** Is there another point (not id) for this project? */
const hasPoint = async (proj: string, id: string) => !!(await TerminalDoc.exists({ parent: P, "data.proj": proj, _id: { $ne: `${P}/${id}` } }));

export async function roadmapAction(w: RoadWho, b: U, v2 = false): Promise<U> {
  guard(w);
  await connectDb();
  const action = String(b.action ?? "");
  if (action === "preview" || action === "send") return updatePost(w, b, action === "send");

  if (action === "picture") return picture(b);

  if (action === "create") {
    const rs = await rows();
    if (rs.length >= MAX) throw new RoadError(`The roadmap is full (${MAX} points). Delete old ones first.`);
    // from = text of a point that someone deleted while you were writing in it.
    const from = b.from && typeof b.from === "object" ? clean({ ...b.from, list: "staff", reveal: "" }) : null;
    // mustLink = "Add to roadmap" in the Project Tracker: without the link there is nothing to add.
    if (from?.proj) await mayLink(w, from.proj).catch((e) => { if (b.mustLink === true) throw e; from.proj = ""; });
    let id = from?.proj ? `p_${from.proj}` : autoId(); // one fixed id per project, so two people who switch it on together can't make two points
    const now = new Date();
    // Always starts on Staff only, so nothing leaks by mistake.
    const p: Point = { title: str(b.title, 80) || "New point", when: "", stage: "later", list: "staff", order: Math.max(0, ...rs.map((r) => r.p.order)) + 1, bullets: [], images: [], proj: "", tease: true, reveal: "", ...from, createdBy: w.uid, createdAtISO: nowISO(), updatedBy: w.uid, updatedAtISO: nowISO() };
    for (let n = 2; ; n++) {
      try { await TerminalDoc.create({ _id: `${P}/${id}`, parent: P, docId: id, createTime: now, updateTime: now, data: p }); break; }
      catch (e) {
        if ((e as { code?: number }).code !== 11000 || n > MAX) throw e;
        if (await hasPoint(p.proj, "")) throw new RoadError("This project is already on the roadmap.", 409);
        id = `p_${p.proj}_${n}`; // the point with that id has another project now
      }
    }
    // Someone linked another point to this project at the same moment: take this one back.
    if (p.proj && await hasPoint(p.proj, id)) { await TerminalDoc.deleteOne({ _id: `${P}/${id}` }); throw new RoadError("Someone else is adding this project to the roadmap too. Look again in a moment.", 409); }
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
  if (!v2 && old.list === "all" && n.list === "sup") n.list = "all"; // an older Hub shows "all" as Supporters and sends that back
  if (forSup(n.list) && n.list !== old.list && !(old.list === "all")) mustBoss(w, n.list === "all" ? "show a point to everyone" : "show a point to supporters");
  if (n.reveal !== old.reveal && n.reveal) { mustBoss(w, "set a reveal date"); if (n.reveal <= unitDay()) throw new RoadError("Pick a reveal date after today, or use Reveal now."); }
  if (n.proj !== old.proj) await mayLink(w, n.proj, id);
  // A reveal date was approved for the text of that day. Other staff may edit, but then the date must be set again.
  const seen = n.proj && n.proj === old.proj ? fromProject(old, ((await TerminalDoc.findById(`projects_v2/${old.proj}`, { "data.status": 1, "data.deadline": 1, "data.privacy": 1 }).lean()) as U | null)?.data ?? null) : old; // what the page showed: the project fills stage and date
  const changed = (["title", "when", "stage", "bullets", "images", "proj"] as const).some((k) => JSON.stringify(n[k]) !== JSON.stringify(seen[k]));
  const dropped = !!n.reveal && changed && !isBoss(w.role);
  if (dropped) n.reveal = "";
  const set = Object.fromEntries(Object.entries({ ...n, ...(n.proj ? { type: "" } : {}), updatedBy: w.uid, updatedAtISO: nowISO() }).map(([k, v]) => [`data.${k}`, v]));
  // Saves only on top of the version you opened, so two people can't overwrite each other.
  const saved = new Date();
  const r = iso((d as U).updateTime) === String(b.version ?? "") && (await TerminalDoc.updateOne({ _id: `${P}/${id}`, updateTime: (d as U).updateTime }, { $set: { ...set, updateTime: saved } })).modifiedCount;
  if (!r) throw new RoadError("Someone else changed this point. Copy your text, press Undo changes, then add it again.", 409);
  // Someone linked another point to this project at the same moment: put this point back as it was.
  if (n.proj && n.proj !== old.proj && await hasPoint(n.proj, id)) {
    await TerminalDoc.updateOne({ _id: `${P}/${id}`, updateTime: saved }, { $set: { data: old, updateTime: (d as U).updateTime } });
    throw new RoadError("Someone else just put this project on the roadmap. Pick another project.", 409);
  }
  if (n.list !== old.list) await audit(w, forSup(n.list) && !forSup(old.list) ? "ROADMAP POINT REVEALED" : "ROADMAP LIST CHANGED", `${n.title}: ${old.list} → ${n.list}`);
  else await audit(w, "ROADMAP POINT SAVED", n.title);
  const out = { saved: n.list === "all" && !v2 ? { ...n, list: "sup" } : n, version: saved.toISOString() }; // the page goes on from exactly this version
  if (dropped) return { ok: true, ...out, warn: true, msg: "Saved. The reveal date was removed because the point changed. Commander or Developer must set it again." };
  return { ok: true, ...out, msg: forSup(n.list) && !forSup(old.list) ? "Revealed. Supporters see it when you send the next update." : "Saved" };
}

/** The Roadmap picture as a PNG. have = the version the page already shows, so nothing is drawn or sent twice. */
const drawn = new Map<string, Promise<string>>(); // the promise, so two people who open the page together draw it once
async function picture(b: U): Promise<U> {
  const kind = b.kind === "patreon" ? "patreon" : "public", year = Number(b.year);
  if (!Number.isInteger(year) || year < 2020 || year > 2100) throw new RoadError("Pick a year.");
  const pic = buildPicture((await rows()).map(toPic), kind, year, unitDay()), hash = picHash(pic);
  const alt = inWords(pic);
  if (b.have === hash) return { ok: true, hash, alt, same: true };
  let png = drawn.get(hash);
  if (!png) {
    png = drawPicture(pic).then((x) => x.toString("base64"));
    drawn.set(hash, png);
    png.catch(() => drawn.delete(hash));
    if (drawn.size > 6) drawn.delete(drawn.keys().next().value!);
  }
  return { ok: true, hash, alt, png: await png };
}

/**
 * preview → what Cortana would post · send → Cortana posts it, if it is still the same as the preview (hash).
 * #patreon-net (new post, pinned post) and #announcements (public picture) are two jobs, so one can fail without the other. sent = the parts that need no second try.
 */
async function updatePost(w: RoadWho, b: U, send: boolean): Promise<U> {
  mustBoss(w, "send updates");
  const post = b.post === true, pin = b.pin === true, pub = b.pub === true;
  const ask: Ask = { ids: post ? [...new Set((Array.isArray(b.ids) ? b.ids : []).map(String))] : [], message: post ? String(b.message ?? "").trim().slice(0, 1500) : "", post, ping: post && b.ping === true, pin, pic: (post || pin) && b.pic === true, pub, note: pub ? String(b.note ?? "").trim().slice(0, 1000) : "" };
  const x = await build(ask);
  if (x.missing) throw new RoadError("One of these points can't be shown to supporters any more. Check the list again.", 409);
  if (tooLong(x.update)) throw new RoadError("Too long for one Discord post. Pick fewer points or write a shorter message.");
  if (tooLong(x.pinned)) throw new RoadError("The pinned roadmap is too long for one Discord post. Use fewer or shorter bullet points, or untick the pinned post.");
  if (x.empty) throw new RoadError(`The public picture of ${x.pics.public!.year} is empty. Put a point with a date in ${x.pics.public!.year} on Everyone, or untick #announcements.`);
  if (!send) return { ok: true, update: x.update, pinned: x.pinned, pub: x.pub, hash: x.hash };

  if (!post && !pin && !pub) throw new RoadError("Pick where to send it.");
  if (post && !ask.ids.length) throw new RoadError("Pick at least one point.");
  if (pin && !x.sup) throw new RoadError("There are no points that supporters may see.");
  if (x.hash !== b.hash) throw new RoadError("The roadmap changed since the preview. Check the new preview, then send.", 409);
  const pic = ask.pic ? "picture" : "", jobs: Job[] = [];
  // One job per text and picture, for everybody and whatever the options are: the same update can't be sent twice.
  if (post || pin) jobs.push({ id: post ? `road_u_${x.updateHash}` : `road_p_${x.pinnedHash}`, type: "roadmap.post", to: "#patreon-net", redo: !post, data: { ...ask, pub: false, note: "", updateHash: x.updateHash, pinnedHash: x.pinnedHash },
    log: [post ? `${ask.ids.length} points` : "", pin ? "pinned post" : "", pic, ask.ping ? "ping ONI" : ""] });
  if (pub) jobs.push({ id: `road_a_${x.pubHash}`, type: "roadmap.public", to: "#announcements", redo: false, data: { note: ask.note, pubHash: x.pubHash }, log: ["public picture"] });
  const done = await Promise.all(jobs.map((j) => runJob(w, j)));
  const bad = done.filter((d) => d.state === "failed"), old = done.filter((d) => d.state === "before"), fine = done.filter((d) => d.state === "sent" || d.state === "late");
  if (!fine.length) throw new RoadError([...bad, ...old].map((d) => d.msg).join(" "), 409);
  return { ok: true, warn: done.some((d) => d.state !== "sent" || d.warn), failed: bad.length > 0, sent: jobs.filter((_, i) => done[i]!.state !== "failed").map((j) => (j.type === "roadmap.public" ? "pub" : "sup")), msg: done.map((d) => d.msg).join(" "), url: fine.find((d) => d.url)?.url ?? "" };
}

type Job = { id: string; type: string; to: string; redo: boolean; data: U; log: string[] };
/** Give one job to Cortana and wait for the answer. before = it was already sent earlier. */
async function runJob(w: RoadWho, j: Job): Promise<{ state: "sent" | "late" | "failed" | "before"; msg: string; warn?: boolean; url?: string }> {
  const _id = `bot_jobs/${j.id}`, now = new Date();
  // The text itself is kept apart: other staff can read jobs, but not roadmap_state.
  const ref = autoId(), until = new Date(+now + 3600_000).toISOString(), payload = { ref, untilISO: until };
  await TerminalDoc.create({ _id: `roadmap_state/${ref}`, parent: "roadmap_state", docId: ref, createTime: now, updateTime: now, data: j.data });
  let queued = false;
  try {
    await TerminalDoc.create({ _id, parent: "bot_jobs", docId: j.id, createTime: now, updateTime: now, data: { type: j.type, status: "pending", attempts: 0, requestedBy: w.uid, createdAtISO: now.toISOString(), payload } });
    queued = true;
  } catch (e) {
    if ((e as { code?: number }).code !== 11000) throw e;
    const again = { $set: { "data.status": "pending", "data.attempts": 0, "data.requestedBy": w.uid, "data.createdAtISO": now.toISOString(), "data.payload": payload, createTime: now, updateTime: now }, $unset: { "data.error": 1, "data.result": 1, "data.runAtISO": 1 } };
    // It failed before → try again. data.step stays: it tells Cortana if that post may already be in Discord.
    // redo = only the pinned post → that one is edited, so doing it again is always safe.
    queued = !!(await TerminalDoc.updateOne({ _id, "data.status": j.redo ? { $in: ["failed", "done"] } : "failed" }, again)).modifiedCount;
  }
  if (!queued) {
    if (!j.redo && await TerminalDoc.exists({ _id, "data.status": "done" })) { await TerminalDoc.deleteOne({ _id: `roadmap_state/${ref}` }); return { state: "before", msg: `${j.to}: this was already sent. To send it again, change the message.` }; }
    // Still waiting for Cortana: what you picked now counts (with or without ping, pinned post), and it gets another hour.
    const old = ((await TerminalDoc.findById(_id, { data: 1 }).lean()) as U | null)?.data?.payload?.ref;
    if ((await TerminalDoc.updateOne({ _id, "data.status": "pending", "data.payload.ref": old }, { $set: { "data.payload": payload, "data.requestedBy": w.uid } })).modifiedCount) await TerminalDoc.deleteOne({ _id: `roadmap_state/${old}` });
    else await TerminalDoc.deleteOne({ _id: `roadmap_state/${ref}` });
  }
  if (queued) await audit(w, "ROADMAP UPDATE SENT", `${j.to} · ${j.log.filter(Boolean).join(" · ")}`);
  for (const end = Date.now() + 17_000; Date.now() < end;) {
    await new Promise((r) => setTimeout(r, 1000));
    const d = ((await TerminalDoc.findById(_id, { data: 1 }).lean()) as U | null)?.data as U | undefined;
    if (d?.status === "failed") return { state: "failed", msg: `${j.to}: ${String(d.error || "Cortana could not post it.")}` };
    if (d?.status === "done") return { state: "sent", warn: !!d.result?.warn, msg: d.result?.warn ? `${j.to}: ${d.result.warn}` : `Sent to ${j.to}.`, url: d.result?.url || "" };
  }
  return { state: "late", msg: `${j.to}: Cortana has not answered yet. If Cortana is back within 1 hour, this is sent by itself. You don't need to send it again. If Cortana is online, press Update Cortana & Restart in Bot Server.` };
}
