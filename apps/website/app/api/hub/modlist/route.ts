import { randomBytes } from "node:crypto";
import { TerminalDoc } from "@505th/db";
import { getHubActor, hubJson } from "@/lib/hub/auth";
import { can } from "@/lib/terminal/access";

export const dynamic = "force-dynamic";
/**
 * Hub → MODLIST (approved mock 12 Dec). Access "set". Same data as the website Modlist page.
 * GET → current list (bot_state/modlist), history (modlist_history, newest 30, without mod lists), ping role set?
 * GET ?history=<id> → that post's mods (for "download preset").
 * POST { mods, presetName, note, ping } → bot_jobs "modlist.post" (Cortana re-checks access), waits up to 30 s.
 */
type U = Record<string, any>;
const deny = (a: { role: string; access: unknown } | null) => (!a ? hubJson({ error: "unauthenticated" }, 401) : !can(a.role as never, a.access as never, "set") ? hubJson({ error: "Only Developers / Command can post the modlist." }, 403) : null);

export async function GET(req: Request) {
  const a = await getHubActor(req); const d0 = deny(a); if (d0) return d0;
  const hid = new URL(req.url).searchParams.get("history");
  if (hid) {
    if (!/^\d{8,14}$/.test(hid)) return hubJson({ error: "Invalid id." }, 400);
    const h = (await TerminalDoc.findById(`modlist_history/${hid}`, { data: 1 }).lean())?.data as U | undefined;
    if (!h) return hubJson({ error: "Not found." }, 404);
    return hubJson({ mods: h.mods ?? [], presetName: h.presetName ?? "505th Modlist" });
  }
  const [cur, hist, cfg] = await Promise.all([
    TerminalDoc.findById("bot_state/modlist", { data: 1 }).lean(),
    TerminalDoc.find({ parent: "modlist_history" }, { docId: 1, "data.presetName": 1, "data.atISO": 1, "data.byName": 1, "data.count": 1, "data.added": 1, "data.removed": 1, "data.first": 1, "data.jumpUrl": 1 })
      .sort({ docId: -1 }).limit(30).lean(),
    TerminalDoc.findById("settings/cortana", { "data.aux": 1, "data.modlistChannelId": 1 }).lean(),
  ]);
  const c = (cur?.data ?? null) as U | null;
  const s = (cfg?.data ?? {}) as U;
  return hubJson({
    current: c ? { mods: c.mods ?? [], presetName: c.presetName ?? "505th Modlist", note: c.note ?? "", updatedAtISO: c.updatedAtISO ?? "", byName: c.byName ?? "", jumpUrl: c.jumpUrl ?? "" } : null,
    history: (hist as U[]).map((h) => { const d = (h.data ?? {}) as U; return { id: String(h.docId), presetName: d.presetName ?? "", atISO: d.atISO ?? "", byName: d.byName ?? "", count: d.count ?? 0, added: d.added ?? 0, removed: d.removed ?? 0, first: !!d.first, jumpUrl: d.jumpUrl ?? "" }; }),
    channelSet: !!(s.modlistChannelId || s.aux?.channelId), pingRoleSet: !!s.aux?.pingRoleId,
  });
}

export async function POST(req: Request) {
  const a = await getHubActor(req); const d0 = deny(a); if (d0 || !a) return d0!;
  const b = ((await req.json().catch(() => null)) ?? {}) as U;
  const mods = (Array.isArray(b.mods) ? b.mods : []).map((m: U) => ({ name: String(m?.name ?? "").trim().slice(0, 200), id: String(m?.id ?? "") }))
    .filter((m: { name: string; id: string }) => m.name && /^\d{1,20}$/.test(m.id));
  if (!mods.length || mods.length > 500) return hubJson({ error: "Import a preset with 1–500 mods first." }, 400);
  const payload = { mods, presetName: String(b.presetName ?? "505th Modlist").slice(0, 100), note: String(b.note ?? "").slice(0, 1500), ping: b.ping === true };
  const now = new Date();
  const id = Array.from(randomBytes(20), (x) => "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789"[x % 62]).join("");
  await TerminalDoc.create({ _id: `bot_jobs/${id}`, parent: "bot_jobs", docId: id, createTime: now, updateTime: now,
    data: { type: "modlist.post", payload, status: "pending", attempts: 0, requestedBy: a.uid, createdAtISO: now.toISOString() } });
  for (let n = 0; n < 30; n++) {
    await new Promise((r) => setTimeout(r, 1000));
    const j = (await TerminalDoc.findById(`bot_jobs/${id}`, { data: 1 }).lean())?.data as U | undefined;
    if (j?.status === "done") return hubJson({ ok: true, result: j.result ?? null });
    if (j?.status === "failed") return hubJson({ error: String(j.error || "Cortana could not post it.") }, 500);
  }
  return hubJson({ ok: true, queued: true });
}
