import { createHash } from "node:crypto";
import { TerminalDoc } from "@505th/db";
import { buildPicture, fromProject, pictureYear, type Pic, type PicKind, type PicPoint } from "./picture-core";
import { buildPinned, buildPublic, buildUpdate, byRoute, forSup, publicText, type Embed, type Point, type PostPoint } from "./post-core";

/**
 * The roadmap as it is in the database now. Used by the website (preview) AND by Cortana (right before posting), so a post is
 * always made from the live points: Cortana never posts text that someone else handed over.
 */
type U = Record<string, any>;
type Proj = { title: string; status: string; tasks?: { done: boolean; parent: string | null }[] } & U;
/** p = the point as people see it: a linked project fills stage and date. off = that project is cancelled, so the point is shown nowhere. */
export type Row = { id: string; p: Point; version: string; pct: number | null; proj: Proj | null; off: boolean };
export const sha = (s: string) => createHash("sha256").update(s).digest("hex").slice(0, 32);
/** Today in unit time (PST). */
export const unitDay = () => new Date().toLocaleDateString("en-CA", { timeZone: "America/Los_Angeles" });
export const picHash = (p: Pic) => sha(JSON.stringify(p));
export const iso = (v: unknown) => (v ? new Date(v as string).toISOString() : "");
const pctOf = (p: Proj) => { const t = (p.tasks ?? []).filter((x) => !x.parent); return t.length ? Math.round((t.filter((x) => x.done).length / t.length) * 100) : p.status === "done" ? 100 : 0; };

/** A finished point whose project was deleted to save space: it still counts as a finished project of its type. */
const kept = (p: Point, proj: unknown) => !proj && !!p.type && p.stage === "done";

/** All points. A linked project that is private now gives no progress: the roadmap must not tell what happens in it. */
export async function rows(): Promise<Row[]> {
  const read = () => TerminalDoc.find({ parent: "roadmap" }, { docId: 1, data: 1, updateTime: 1 }).lean();
  let docs = await read();
  const ids = [...new Set(docs.map((d) => String(((d as U).data as Point).proj || "")).filter(Boolean))];
  const pr = ids.length ? await TerminalDoc.find({ parent: "projects_v2", docId: { $in: ids } }, { docId: 1, "data.title": 1, "data.tasks": 1, "data.status": 1, "data.deadline": 1, "data.category": 1, "data.ownerUid": 1, "data.privacy": 1, "data.members": 1 }).lean() : [];
  const by = new Map(pr.map((d) => [String(d.docId), (d as U).data as Proj]));
  // A project that is gone may have been deleted since the points were read: read them again, now its point has the note about it.
  if (by.size < ids.length) docs = await read();
  return docs.map((d) => {
    const raw = (d as U).data as Point, proj = by.get(raw.proj) ?? null, { gone, ...rest } = raw;
    const { off, ...p } = !proj && raw.proj && gone ? { ...rest, ...gone } : fromProject(rest as Point, proj as never);
    return { id: String(d.docId), p, off, version: iso((d as U).updateTime), proj, pct: proj && proj.privacy !== "private" ? pctOf(proj) : kept(p as Point, proj) ? 100 : null }; }).sort((a, b) => byRoute(a.p, b.p) || a.id.localeCompare(b.id));
}
export const toPost = (r: Row): PostPoint => ({ id: r.id, title: r.p.title, when: r.p.when, stage: r.p.stage, list: r.p.list, bullets: r.p.bullets, images: r.p.images, tease: r.p.tease, pct: r.pct });
export const toPic = (r: Row): PicPoint => ({ title: r.p.title, when: r.p.when, stage: r.p.stage, list: r.p.list, tease: r.p.tease, off: r.off, proj: r.proj && r.proj.privacy !== "private" ? { category: String(r.proj.category ?? "Other"), status: r.proj.status, tasks: r.proj.tasks ?? [] } : kept(r.p, r.proj) ? { category: r.p.type!, status: "done", tasks: [] } : null });

/** pic = the Patreon picture in the update and in the pinned post · pub + note = the public picture with a message in #announcements. */
export type Ask = { ids: string[]; message: string; post: boolean; ping: boolean; pin: boolean; pic: boolean; pub: boolean; note: string };
/** pics = what Cortana draws. empty = the public picture has nothing in it yet. */
export type Built = { update: Embed | null; pinned: Embed | null; pub: Embed | null; pics: Partial<Record<PicKind, Pic>>; empty: boolean; updateHash: string; pinnedHash: string; pubHash: string; hash: string; sent: { id: string; hash: string }[]; missing: number; sup: number };
/** Exactly what would be posted now. The hashes prove that nothing changed since the preview. */
export async function build(a: Ask): Promise<Built> {
  const all = await rows(), day = unitDay(), year = pictureYear(day), draw = (k: PicKind) => buildPicture(all.map(toPic), k, year, day);
  const pts = all.filter((r) => !r.off).map(toPost), sup = pts.filter((p) => forSup(p.list)), chosen = sup.filter((p) => a.ids.includes(p.id));
  const update = a.post ? buildUpdate(pts, a.ids, a.message) : null, pinned = a.pin ? buildPinned(pts) : null;
  const pics: Built["pics"] = {}, pub = a.pub ? buildPublic(year, a.note) : null;
  if (a.pic && (update || pinned)) { const pic = picHash((pics.patreon = draw("patreon"))); for (const e of [update, pinned]) if (e) { e.pic = pic; e.image = ""; } }
  if (pub) pub.pic = picHash((pics.public = draw("public")));
  const updateHash = update ? sha(JSON.stringify(update)) : "", pinnedHash = pinned ? sha(JSON.stringify(pinned)) : "", pubHash = pub ? sha(JSON.stringify(pub)) : "";
  return { update, pinned, pub, pics, empty: !!pics.public && !pics.public.rows.length && pics.public.quarters.every((q) => !q.items.length), updateHash, pinnedHash, pubHash, hash: sha(JSON.stringify([updateHash, pinnedHash, a.ping, pubHash])), sent: a.post ? chosen.map((p) => ({ id: p.id, hash: sha(publicText(p)) })) : [], missing: a.ids.length - chosen.length, sup: sup.length };
}
