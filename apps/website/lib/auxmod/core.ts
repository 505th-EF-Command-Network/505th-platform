import { randomBytes } from "node:crypto";
import { TerminalDoc, connectDb } from "@505th/db";
import { can } from "@/lib/terminal/access";
import { cleanForm, problem } from "./post-core";

/**
 * CORTANA COMMAND → AUX MOD UPDATE (approved mock 2026-12-23) — shared by /api/hub/auxmod (app) and /api/terminal/auxmod (website).
 * Access "bot" (Developer / Commander). Cortana does the posting (jobs auxmod.post / auxmod.edit) and checks again.
 */
type U = Record<string, any>;
export type AuxWho = { uid: string; role: string; access?: unknown };
export class AuxError extends Error { constructor(msg: string, public status = 400) { super(msg); } }

const MOD_UPDATES = "1336876606270210159", MOD_ROLE = "1382495478176026716"; // used when Cortana Setup is empty (same as Cortana)
const guard = (w: AuxWho) => { if (!can(w.role, w.access, "bot")) throw new AuxError("Only Developer and Commander can post Aux Mod updates.", 403); };
const data = async (path: string, f: Record<string, 1>) => ((await TerminalDoc.findById(path, f).lean()) as U | null)?.data as U | undefined;

export async function listAuxMod(w: AuxWho) {
  guard(w);
  await connectDb();
  const s = (await data("settings/cortana", { "data.aux": 1, "data.announce": 1 })) ?? {};
  const ids = { channel: String(s.aux?.channelId || MOD_UPDATES), role: String(s.aux?.pingRoleId ?? MOD_ROLE), announce: String(s.announce?.channelId || "") };
  const [ch, role, ann, posts] = await Promise.all([
    data(`discord_channels/${ids.channel}`, { data: 1 }), ids.role ? data(`discord_roles/${ids.role}`, { data: 1 }) : undefined, ids.announce ? data(`discord_channels/${ids.announce}`, { data: 1 }) : undefined,
    TerminalDoc.find({ parent: "auxmod_posts", "data.messageId": { $exists: true }, "data.deletedAtISO": { $exists: false } }, { docId: 1, data: 1 }).sort({ "data.atISO": -1 }).limit(20).lean(),
  ]);
  return {
    channel: { id: ids.channel, name: String(ch?.name ?? ""), ok: !!ch && ch.botCanSend !== false },
    role: ids.role ? { id: ids.role, name: String(role?.name ?? "") } : null, // null = "No ping" in Cortana Setup
    announce: ann ? { id: ids.announce, name: String(ann.name ?? ""), ok: ann.botCanSend !== false } : null,
    posts: (posts as U[]).map((p) => ({ id: String(p.docId), ...cleanForm(p.data), seen: String(p.data?.editedAtISO ?? p.data?.atISO ?? ""), atISO: String(p.data?.atISO ?? ""), byName: String(p.data?.byName ?? ""), editedByName: String(p.data?.editedByName ?? ""), jumpUrl: String(p.data?.jumpUrl ?? "") })),
  };
}

export async function auxModAction(w: AuxWho, b: U): Promise<U> {
  guard(w);
  const action = String(b.action ?? "");
  if (action !== "post" && action !== "edit") throw new AuxError("Unknown action.");
  const form = cleanForm(b.form), bad = problem(form);
  if (bad) throw new AuxError(bad);
  if (action === "edit" && !/^[A-Za-z0-9]{10,40}$/.test(String(b.id ?? ""))) throw new AuxError("Bad request.");
  const payload = action === "post" ? { form, notice: b.notice === true, ping: b.notice === true && b.ping === true } : { id: String(b.id), seen: String(b.seen ?? "").slice(0, 40), form };
  await connectDb();
  const id = randomBytes(10).toString("hex"), _id = `bot_jobs/${id}`, now = new Date();
  await TerminalDoc.create({ _id, parent: "bot_jobs", docId: id, createTime: now, updateTime: now, data: { type: `auxmod.${action}`, payload, status: "pending", attempts: 0, requestedBy: w.uid, createdAtISO: now.toISOString() } });
  // The app gives up after 25 s, so answer before that.
  for (const end = Date.now() + 17_000; Date.now() < end;) {
    await new Promise((r) => setTimeout(r, 1000));
    const j = await data(_id, { data: 1 });
    if (j?.status === "failed") throw new AuxError(String(j.error || "Cortana could not do it."), 409);
    if (j?.status === "done") return { ok: true, warn: !!j.result?.warn, msg: j.result?.warn || (action === "post" ? "Aux Mod update posted" : "Post edited, no ping"), url: j.result?.url || "" };
  }
  return { ok: true, warn: true, waiting: true, msg: "Cortana has not answered yet. It is done by itself when Cortana is back. Don't send it again." };
}
