/**
 * 📱 PHONE ALERTS (approved mock 2026-11-13). Every new 🔔 alert (notifications/<uid>/items/*) is also sent as a
 * web push to that person's phones (iPhone Home Screen app, Android Chrome) — if they turned it on.
 *   Phones:   push_subs/<id> { uid, endpoint, keys, name, enabled, createdISO, lastISO }  (made by /api/me/push)
 *   Choices:  users/<uid>.data.phonePrefs { ev: {kind: bool}, quiet, from, to, letOps, preview, badge, skipHub, tz }
 *             Quiet time uses tz (set by the phone page), else the time zone of their Hub PC (users.data.tz), else UK.
 * Needs VAPID_PUBLIC_KEY + VAPID_PRIVATE_KEY in .env.local (private key never leaves the bot server).
 * Quiet time doesn't drop alerts: push_held/<uid> remembers which ones, and when quiet time ends one message says what came (releaseHeld).
 * Dead phones (404 / 410 from the push service) are removed.
 */
import webpush from "web-push";
import { HubSession, Member, TerminalDoc } from "@505th/db";
import { env } from "./env.ts";
import { onDbChange } from "./live.ts";
import { log } from "./log.ts";
import { heldSummary, hidden, inQuiet, kindOf, linkOf } from "./push-core.ts";

type U = Record<string, any>;
const DEFAULT_EV: Record<string, boolean> = { message: true, invite: true, tag: true, op: true, event: false, ticket: true, bct: false, project: false, rank: true, note: true, net: true, staff: true };
async function onHub(uid: string) {
  const m = await Member.findOne({ $or: [{ legacyId: uid }, ...(/^[a-f0-9]{24}$/.test(uid) ? [{ _id: uid }] : [])] }, { _id: 1 }).lean();
  return !!m && !!(await HubSession.exists({ member: m._id, revokedAt: { $exists: false }, lastUsedAt: { $gt: new Date(Date.now() - 3 * 60_000) } }));
}

const phonesOf = async (uid: string) => (await TerminalDoc.find({ parent: "push_subs", "data.uid": uid, "data.enabled": { $ne: false } }, { data: 1 }).lean()) as U[];
/** Never saved → 23:00–08:00, the same as the phone page shows. */
const quietOf = (u: U) => ({ ...u, quiet: u.quiet ?? "night" });
const wants = (u: U, kind: string) => (u.ev?.[kind] ?? DEFAULT_EV[kind]) !== false;

async function send(uid: string, id: string, n: U) {
  const subs = await phonesOf(uid);
  if (!subs.length) return;
  const kind = kindOf(String(n.type ?? ""), String(n.title ?? ""), String(n.event ?? ""));
  const me = ((await TerminalDoc.findById(`users/${uid}`, { "data.phonePrefs": 1, "data.tz": 1 }).lean()) as U | null)?.data ?? {};
  const u = me.phonePrefs ?? {};
  if (kind !== "test") {
    if (!wants(u, kind)) return;
    if (inQuiet(quietOf(u), String(u.tz || me.tz || "")) && !(kind === "op" && u.letOps !== false)) return hold(uid, id);
    if (u.skipHub !== false && (await onHub(uid))) return;
  }
  const badge = u.badge === false ? undefined : await TerminalDoc.countDocuments({ parent: `notifications/${uid}/items`, "data.read": { $ne: true } });
  const hide = u.preview === false ? hidden(kind) : null;
  const payload = JSON.stringify({
    title: hide?.title ?? String(n.title ?? "505th").slice(0, 120),
    body: hide?.body ?? String(n.body ?? "").slice(0, 240),
    url: linkOf(kind, n), tag: kind === "message" ? "msg" : undefined, badge,
  });
  await deliver(uid, subs, payload, 3600, kind === "op" || kind === "message" || kind === "test");
}

/** Remember exactly which alerts came in quiet time. */
async function hold(uid: string, id: string) {
  const now = new Date();
  const save = () => TerminalDoc.updateOne({ _id: `push_held/${uid}` }, { $setOnInsert: { parent: "push_held", docId: uid, createTime: now, "data.uid": uid }, $set: { updateTime: now }, $addToSet: { "data.ids": id } }, { upsert: true });
  // Two alerts at the same moment can both try to make the record (11000): the second try then finds it.
  await save().catch((e: { code?: number }) => { if (e.code !== 11000) throw e; return save(); });
}

const MAX_TRIES = 5;
/**
 * Every minute: whose quiet time ended? → one message about the held alerts that are still unread.
 * data.batch = the ids being sent now. It is only removed after sending, so a database or network error is tried again next
 * minute (max 5 times), only to phones not in batch.sentTo. Alerts held in the meantime wait in data.ids for their own message.
 */
async function releaseHeld() {
  const held = (await TerminalDoc.find({ parent: "push_held" }, { docId: 1, data: 1 }).lean()) as U[];
  for (const h of held) await release(h).catch((e) => log.warn(`Phone alerts: summary failed, trying again (${(e as Error).message})`));
}
async function release(h: U) {
  const uid = String(h.docId), now = new Date();
  const me = ((await TerminalDoc.findById(`users/${uid}`, { "data.phonePrefs": 1, "data.tz": 1 }).lean()) as U | null)?.data ?? {};
  const u = me.phonePrefs ?? {};
  if (inQuiet(quietOf(u), String(u.tz || me.tz || ""))) return;
  const done = async () => {
    await TerminalDoc.updateOne({ _id: h._id }, { $unset: { "data.batch": 1 }, $set: { updateTime: now } });
    await TerminalDoc.deleteOne({ _id: h._id, "data.ids": { $size: 0 } }); // an alert held in the meantime stays for next time
  };
  let batch = h.data?.batch as { ids: string[]; sentTo: string[]; tries: number } | undefined;
  if (!batch) {
    batch = { ids: h.data?.ids ?? [], sentTo: [], tries: 0 };
    await TerminalDoc.updateOne({ _id: h._id }, { $set: { "data.batch": batch, updateTime: now }, $pullAll: { "data.ids": batch.ids } });
  }
  if (batch.tries >= MAX_TRIES) return done();
  const ids = batch.ids, sent = batch.sentTo;
  const subs = (await phonesOf(uid)).filter((s) => !sent.includes(String(s._id)));
  if (!subs.length || (u.skipHub !== false && (await onHub(uid)))) return done();
  const docs = (await TerminalDoc.find({ _id: { $in: ids }, $or: [{ "data.read": { $ne: true } }, { "data.muted": true }] }, { data: 1 }).sort({ "data.createdAt": -1 }).lean()) as U[];
  const list = docs.map((d) => ({ n: d.data as U, k: kindOf(String(d.data?.type ?? ""), String(d.data?.title ?? ""), String(d.data?.event ?? "")) })).filter((x) => wants(u, x.k));
  if (!list.length) return done();
  const badge = u.badge === false ? undefined : await TerminalDoc.countDocuments({ parent: `notifications/${uid}/items`, "data.read": { $ne: true } });
  const titles = list.map(({ n, k }) => (k === "op" ? "Earlier: " : "") + String(n.title ?? "Alert").slice(0, 80));
  const failed = await deliver(uid, subs, JSON.stringify({ ...heldSummary(titles, u.preview !== false), url: "/terminal#panel-alerts", tag: `quiet-${String(ids[0]).split("/").pop()}`, badge }), 6 * 3600, false,
    (phone) => TerminalDoc.updateOne({ _id: h._id }, { $addToSet: { "data.batch.sentTo": phone } }));
  if (!failed) return done();
  await TerminalDoc.updateOne({ _id: h._id }, { $inc: { "data.batch.tries": 1 } });
}

/** Send to each phone; onSent runs right after each one that got it. Returns how many failed (dead phones are removed, not counted). */
async function deliver(uid: string, subs: U[], payload: string, ttl: number, high: boolean, onSent?: (phone: string) => Promise<unknown>) {
  let failed = 0;
  for (const s of subs) {
    try {
      await webpush.sendNotification({ endpoint: s.data.endpoint, keys: s.data.keys }, payload, { TTL: ttl, urgency: high ? "high" : "normal" });
      await onSent?.(String(s._id)).catch((e) => log.warn(`Phone alerts: ${(e as Error).message}`));
      await TerminalDoc.updateOne({ _id: s._id }, { $set: { "data.lastISO": new Date().toISOString() } }).catch(() => {});
    } catch (e) {
      const code = (e as { statusCode?: number }).statusCode;
      if (code === 404 || code === 410) { await TerminalDoc.deleteOne({ _id: s._id }).catch(() => {}); log.info(`Phone alerts: removed a dead phone for ${uid}`); }
      else { failed++; log.warn(`Phone alerts: send failed (${code ?? (e as Error).message})`); }
    }
  }
  return failed;
}

export function startPush() {
  if (!env.VAPID_PUBLIC_KEY || !env.VAPID_PRIVATE_KEY) { log.info("Phone alerts: off (set VAPID_PUBLIC_KEY + VAPID_PRIVATE_KEY in .env.local)."); return; }
  webpush.setVapidDetails("https://www.505expeditionaryforce.com", env.VAPID_PUBLIC_KEY, env.VAPID_PRIVATE_KEY);
  onDbChange((top, c) => {
    if (top !== "notifications" || c.operationType !== "insert") return;
    const d = c.fullDocument as U | undefined;
    const uid = String(d?.parent ?? "").split("/")[1];
    if (!uid || !d?.data) return;
    void send(uid, String(d._id), d.data).catch((e) => log.warn(`Phone alerts: ${(e as Error).message}`));
  });
  let busy = false;
  setInterval(() => { if (busy) return; busy = true; releaseHeld().catch((e) => log.warn(`Phone alerts: ${(e as Error).message}`)).finally(() => (busy = false)); }, 60_000);
  log.ok("Phone alerts on (web push).");
}
