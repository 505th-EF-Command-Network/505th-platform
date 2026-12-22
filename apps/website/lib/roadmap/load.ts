import { createHash } from "node:crypto";
import { TerminalDoc } from "@505th/db";
import { buildPinned, buildUpdate, byRoute, publicText, type Embed, type Point, type PostPoint } from "./post-core";

/**
 * The roadmap as it is in the database now. Used by the website (preview) AND by Cortana (right before posting), so a post is
 * always made from the live points: Cortana never posts text that someone else handed over.
 */
type U = Record<string, any>;
type Proj = { title: string; status: string; tasks?: { done: boolean; parent: string | null }[] } & U;
export type Row = { id: string; p: Point; version: string; pct: number | null; proj: Proj | null };
export const sha = (s: string) => createHash("sha256").update(s).digest("hex").slice(0, 32);
export const iso = (v: unknown) => (v ? new Date(v as string).toISOString() : "");
const pctOf = (p: Proj) => { const t = (p.tasks ?? []).filter((x) => !x.parent); return t.length ? Math.round((t.filter((x) => x.done).length / t.length) * 100) : p.status === "done" ? 100 : 0; };

export async function rows(): Promise<Row[]> {
  const docs = await TerminalDoc.find({ parent: "roadmap" }, { docId: 1, data: 1, updateTime: 1 }).lean();
  const ids = [...new Set(docs.map((d) => String(((d as U).data as Point).proj || "")).filter(Boolean))];
  const pr = ids.length ? await TerminalDoc.find({ parent: "projects_v2", docId: { $in: ids } }, { docId: 1, "data.title": 1, "data.tasks": 1, "data.status": 1, "data.ownerUid": 1, "data.privacy": 1, "data.members": 1 }).lean() : [];
  const by = new Map(pr.map((d) => [String(d.docId), (d as U).data as Proj]));
  return docs.map((d) => { const p = (d as U).data as Point, proj = by.get(p.proj) ?? null; return { id: String(d.docId), p, version: iso((d as U).updateTime), proj, pct: proj ? pctOf(proj) : null }; }).sort((a, b) => byRoute(a.p, b.p) || a.id.localeCompare(b.id));
}
export const toPost = (r: Row): PostPoint => ({ id: r.id, title: r.p.title, when: r.p.when, stage: r.p.stage, list: r.p.list, bullets: r.p.bullets, images: r.p.images, tease: r.p.tease, pct: r.pct });

export type Ask = { ids: string[]; message: string; post: boolean; ping: boolean; pin: boolean };
export type Built = { update: Embed | null; pinned: Embed | null; updateHash: string; pinnedHash: string; hash: string; sent: { id: string; hash: string }[]; missing: number; sup: number };
/** Exactly what would be posted now. The hashes prove that nothing changed since the preview. */
export async function build(a: Ask): Promise<Built> {
  const pts = (await rows()).map(toPost), sup = pts.filter((p) => p.list === "sup"), chosen = sup.filter((p) => a.ids.includes(p.id));
  const update = a.post ? buildUpdate(pts, a.ids, a.message) : null, pinned = a.pin ? buildPinned(pts) : null;
  const updateHash = update ? sha(JSON.stringify(update)) : "", pinnedHash = pinned ? sha(JSON.stringify(pinned)) : "";
  return { update, pinned, updateHash, pinnedHash, hash: sha(JSON.stringify([updateHash, pinnedHash, a.ping])), sent: a.post ? chosen.map((p) => ({ id: p.id, hash: sha(publicText(p)) })) : [], missing: a.ids.length - chosen.length, sup: sup.length };
}
