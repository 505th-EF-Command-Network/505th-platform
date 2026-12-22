/**
 * 📱 PHONE ALERTS (approved mock 2026-11-13). Every new 🔔 alert (notifications/<uid>/items/*) is also sent as a
 * web push to that person's phones (iPhone Home Screen app, Android Chrome) — if they turned it on.
 *   Phones:   push_subs/<id> { uid, endpoint, keys, name, enabled, createdISO, lastISO }  (made by /api/me/push)
 *   Choices:  users/<uid>.data.phonePrefs { ev: {kind: bool}, quiet, from, to, letOps, preview, badge, skipHub, tz }
 *             Quiet time uses tz (set by the phone page), else the time zone of their Hub PC (users.data.tz), else UK.
 * Needs VAPID_PUBLIC_KEY + VAPID_PRIVATE_KEY in .env.local (private key never leaves the bot server).
 * Dead phones (404 / 410 from the push service) are removed.
 */
import webpush from "web-push";
import { HubSession, Member, TerminalDoc } from "@505th/db";
import { env } from "./env.ts";
import { onDbChange } from "./live.ts";
import { log } from "./log.ts";
import { hidden, inQuiet, kindOf, linkOf } from "./push-core.ts";

type U = Record<string, any>;
const DEFAULT_EV: Record<string, boolean> = { message: true, invite: true, tag: true, op: true, event: false, ticket: true, bct: false, project: false, rank: true, note: true, net: true, staff: true };
async function onHub(uid: string) {
  const m = await Member.findOne({ $or: [{ legacyId: uid }, ...(/^[a-f0-9]{24}$/.test(uid) ? [{ _id: uid }] : [])] }, { _id: 1 }).lean();
  return !!m && !!(await HubSession.exists({ member: m._id, revokedAt: { $exists: false }, lastUsedAt: { $gt: new Date(Date.now() - 3 * 60_000) } }));
}

async function send(uid: string, n: U) {
  const subs = (await TerminalDoc.find({ parent: "push_subs", "data.uid": uid, "data.enabled": { $ne: false } }, { data: 1 }).lean()) as U[];
  if (!subs.length) return;
  const kind = kindOf(String(n.type ?? ""), String(n.title ?? ""), String(n.event ?? ""));
  const me = ((await TerminalDoc.findById(`users/${uid}`, { "data.phonePrefs": 1, "data.tz": 1 }).lean()) as U | null)?.data ?? {};
  const u = me.phonePrefs ?? {};
  if (kind !== "test") {
    if ((u.ev?.[kind] ?? DEFAULT_EV[kind]) === false) return;
    if (inQuiet(u, String(u.tz || me.tz || "")) && !(kind === "op" && u.letOps !== false)) return;
    if (u.skipHub !== false && (await onHub(uid))) return;
  }
  const badge = u.badge === false ? undefined : await TerminalDoc.countDocuments({ parent: `notifications/${uid}/items`, "data.read": { $ne: true } });
  const hide = u.preview === false ? hidden(kind) : null;
  const payload = JSON.stringify({
    title: hide?.title ?? String(n.title ?? "505th").slice(0, 120),
    body: hide?.body ?? String(n.body ?? "").slice(0, 240),
    url: linkOf(kind, n), tag: kind === "message" ? "msg" : undefined, badge,
  });
  for (const s of subs) {
    try {
      await webpush.sendNotification({ endpoint: s.data.endpoint, keys: s.data.keys }, payload, { TTL: 3600, urgency: kind === "op" || kind === "message" || kind === "test" ? "high" : "normal" });
      await TerminalDoc.updateOne({ _id: s._id }, { $set: { "data.lastISO": new Date().toISOString() } }).catch(() => {});
    } catch (e) {
      const code = (e as { statusCode?: number }).statusCode;
      if (code === 404 || code === 410) { await TerminalDoc.deleteOne({ _id: s._id }).catch(() => {}); log.info(`Phone alerts: removed a dead phone for ${uid}`); }
      else log.warn(`Phone alerts: send failed (${code ?? (e as Error).message})`);
    }
  }
}

export function startPush() {
  if (!env.VAPID_PUBLIC_KEY || !env.VAPID_PRIVATE_KEY) { log.info("Phone alerts: off (set VAPID_PUBLIC_KEY + VAPID_PRIVATE_KEY in .env.local)."); return; }
  webpush.setVapidDetails("https://www.505expeditionaryforce.com", env.VAPID_PUBLIC_KEY, env.VAPID_PRIVATE_KEY);
  onDbChange((top, c) => {
    if (top !== "notifications" || c.operationType !== "insert") return;
    const d = c.fullDocument as U | undefined;
    const uid = String(d?.parent ?? "").split("/")[1];
    if (!uid || !d?.data) return;
    void send(uid, d.data).catch((e) => log.warn(`Phone alerts: ${(e as Error).message}`));
  });
  log.ok("Phone alerts on (web push).");
}
