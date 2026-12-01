import { randomBytes } from "node:crypto";
import { AuditLog, HubSession, Member, TerminalDoc } from "@505th/db";
import { getHubActor, hubAudit, hubJson } from "@/lib/hub/auth";
import { PLATOONS, RANKS } from "@/lib/hub/members";
import { can } from "@/lib/terminal/access";

export const dynamic = "force-dynamic";
/**
 * COMMAND CENTRE → SETTINGS (approved mocks 1 Dec): Cortana Setup Wizard · Discord Sync · Discord Link · Discord Role Map. Access "set".
 * Reads: bot_status/cortana, bot_status/discord_sync (Cortana writes after each sync), discord_channels, discord_roles,
 * settings/cortana, settings/discord_role_map (staff), settings/discord_sync (ranks / units), settings/site (invite), settings/webhooks, users.
 * Writes only the fields each page owns. Webhook links are NEVER sent to the app — only "set" + the last 4 characters.
 */
type U = Record<string, any>;
const data = async (id: string) => ((await TerminalDoc.findById(id, { data: 1 }).lean())?.data ?? {}) as U;
const list = async (parent: string): Promise<U[]> => (await TerminalDoc.find({ parent }, { docId: 1, data: 1 }).lean()).map((d) => ({ ...((d.data ?? {}) as U), id: String(d.docId) }));
const deny = (a: { role: string; access: unknown } | null) => !a ? hubJson({ error: "unauthenticated" }, 401) : !can(a.role as never, a.access as never, "set") ? hubJson({ error: "You don't have access to this page." }, 403) : null;

/** Wizard "key channels": settings/cortana field paths the Hub may set. */
const CHANNELS: [string, string, boolean][] = [
  ["announce.channelId", "Announcements", true], ["eventChannelId", "Event sign-ups", true], ["eventListChannelId", "Upcoming events list", false],
  ["missionLogChannelId", "Mission log", false], ["logs.auditId", "Bot / staff audit log", true], ["logs.modLogId", "Moderation log", true],
  ["logs.joinLeaveId", "Join / leave log", false], ["welcome.channelId", "Welcome", false], ["aux.channelId", "Aux mod updates", false],
];
const STAFF = ["commander", "officer", "developer", "staff_nco", "nco", "recruiter"];
const get = (o: U, path: string) => path.split(".").reduce<any>((x, k) => (x == null ? x : x[k]), o);
const counted = (u: U) => u.status !== "pending" && u.status !== "denied";
const name = (u: U) => [String(u.rank || "").split("/").pop()?.trim(), u.callsign || u.name || u.displayName].filter(Boolean).join(" ") || "Unknown";
const HOOKS: [string, string, string][] = [["registration", "NEW SIGN-UP", "When a new member signs up after BCT"], ["approved", "BCT APPROVED", "When staff approve / deny"],
  ["promote", "PROMOTIONS", "Promotions and awards"], ["warning", "WARNINGS", "Warnings on a member's file"], ["platoon", "PLATOON TRANSFERS", "Platoon changes"],
  ["aar", "AAR SUBMITTED", "When an AAR is published"], ["attendance", "ATTENDANCE LOCKED", "When an op is locked"]];
const INVITE_RE = /^https:\/\/(discord\.gg|discord\.com\/invite)\/[\w-]+$/;
const HOOK_RE = /^https:\/\/(discord\.com|discordapp\.com)\/api\/webhooks\/\d+\/[\w-]+$/;

export async function GET(req: Request) {
  const a = await getHubActor(req); const d0 = deny(a); if (d0) return d0;
  const [bot, sync, chans, roles, cfg, staff, rmap, users, site, hooks] = await Promise.all([
    data("bot_status/cortana"), data("bot_status/discord_sync"), list("discord_channels"), list("discord_roles"),
    data("settings/cortana"), data("settings/discord_role_map"), data("settings/discord_sync"), list("users"), data("settings/site"), data("settings/webhooks")]);
  const seen = Date.parse(String(bot.lastHeartbeatISO ?? "")) || 0;
  const roleIds = new Set(roles.map((r) => r.id));
  const people = users.filter(counted);
  // Members Connection (read only): in the Discord server? ever signed in (website or Hub)?
  const inServer = new Set(((Array.isArray(sync.members) ? sync.members : []) as { id: string }[]).map((m) => m.id));
  const names = new Map(((Array.isArray(sync.members) ? sync.members : []) as { id: string; name: string }[]).map((m) => [m.id, m.name]));
  const leftAt = (sync.leftAt ?? {}) as Record<string, string>;
  const mems = await Member.find({ legacyId: { $in: people.map((u) => u.id) } }, { legacyId: 1, discordUsername: 1 }).lean();
  const memOf = new Map(mems.map((m) => [String(m.legacyId), m]));
  const ids = mems.map((m) => m._id);
  const [webIn, hubIn] = await Promise.all([
    AuditLog.aggregate<{ _id: unknown; at: Date }>([{ $match: { action: "sign_in", actor: { $in: ids } } }, { $group: { _id: "$actor", at: { $max: "$createdAt" } } }]),
    HubSession.aggregate<{ _id: unknown; at: Date }>([{ $match: { member: { $in: ids } } }, { $group: { _id: "$member", at: { $max: { $ifNull: ["$lastUsedAt", "$createdAt"] } } } }]),
  ]);
  const lastIn = new Map<string, number>();
  for (const r of [...webIn, ...hubIn]) { const k = String(r._id), t = new Date(r.at).getTime(); if (t > (lastIn.get(k) ?? 0)) lastIn.set(k, t); }
  const connections = people.map((u) => {
    const did = String(u.discordId || ""), m = memOf.get(u.id), last = m ? lastIn.get(String(m._id)) : undefined;
    const status = !did ? "none" : inServer.size && !inServer.has(did) ? "left" : last ? "ok" : "never";
    return { uid: u.id, name: name(u), platoon: u.platoon ?? "", discordName: names.get(did) ?? (m as { discordUsername?: string } | undefined)?.discordUsername ?? "", status,
      leftISO: status === "left" ? leftAt[did] ?? "" : "", lastSignInISO: last ? new Date(last).toISOString() : "" };
  }).sort((x, y) => x.name.localeCompare(y.name));
  const rankMap = (rmap.ranks ?? {}) as Record<string, string>, unitMap = (rmap.units ?? {}) as Record<string, string>, staffMap = (staff.map ?? {}) as Record<string, string[]>;
  const gone = [...Object.entries(rankMap), ...Object.entries(unitMap)].filter(([, id]) => id && !roleIds.has(id)).map(([k]) => k)
    .concat(STAFF.filter((r) => (staffMap[r] ?? []).some((id) => !roleIds.has(id))));
  return hubJson({
    bot: { online: b(bot) && Date.now() - seen < 90_000, botTag: bot.botTag ?? "Cortana", guildName: bot.guildName ?? "", memberCount: bot.memberCount ?? null, missingPerms: Array.isArray(bot.missingPerms) ? bot.missingPerms : [] },
    channels: chans.filter((c) => ["text", "announcement", "forum"].includes(c.type)).map((c) => ({ id: c.id, name: String(c.name ?? ""), parent: c.parentName ?? "", type: c.type, botCanSend: !!c.botCanSend, position: c.position ?? 0 }))
      .sort((x, y) => String(x.parent).localeCompare(String(y.parent)) || x.position - y.position),
    roles: roles.filter((r) => !r.managed).map((r) => ({ id: r.id, name: String(r.name ?? ""), color: r.color ?? "", botCanAssign: !!r.botCanAssign, members: r.members ?? 0, position: r.position ?? 0 }))
      .sort((x, y) => y.position - x.position),
    keyChannels: CHANNELS.map(([path, label, needed]) => ({ path, label, needed, channelId: String(get(cfg, path) ?? "") })),
    setupDoneISO: cfg.setupDoneISO ?? "", setupStep: Number(cfg.setupStep ?? 1),
    autoSync: cfg.autoSync !== false,
    sync: { atISO: sync.atISO ?? "", by: sync.by ?? "", counts: sync.counts ?? {}, changes: sync.changes ?? [], changesAtISO: sync.changesAtISO ?? "", history: sync.history ?? [] },
    staff: Object.fromEntries(STAFF.map((r) => [r, staffMap[r] ?? []])),
    ranks: RANKS.map((r) => ({ key: r, roleId: rankMap[r] ?? "", count: people.filter((u) => u.rank === r).length })).filter((x) => x.count || x.roleId),
    units: PLATOONS.map((p) => ({ key: p, roleId: unitMap[p] ?? "", count: people.filter((u) => u.platoon === p).length })),
    staffCounts: Object.fromEntries(STAFF.map((r) => [r, people.filter((u) => u.role === r).length])),
    goneRoles: gone,
    connections,
    invite: String(site.discord_invite ?? ""),
    hooks: HOOKS.map(([key, label, desc]) => { const v = String(hooks[key] ?? ""); return { key, label, desc, set: !!v, last4: v ? v.slice(-4) : "" }; }),
  });
}
const b = (bot: U) => bot.online !== false && !bot.shutdown;

export async function POST(req: Request) {
  const a = await getHubActor(req); const d0 = deny(a); if (d0 || !a) return d0!;
  const who = { uid: a.uid, name: a.displayName, role: a.role };
  const body = ((await req.json().catch(() => null)) ?? {}) as U;
  const now = new Date();
  const setCfg = (set: U) => TerminalDoc.updateOne({ _id: "settings/cortana" }, { $set: { ...Object.fromEntries(Object.entries(set).map(([k, v]) => [`data.${k}`, v])), updateTime: now }, $setOnInsert: { parent: "settings", docId: "cortana", createTime: now } }, { upsert: true });
  const roleIds = new Set((await TerminalDoc.find({ parent: "discord_roles" }, { docId: 1 }).lean()).map((d) => String(d.docId)));

  switch (body.action) {
    case "channel": {
      const path = String(body.path ?? ""), id = String(body.channelId ?? "");
      const row = CHANNELS.find(([p]) => p === path);
      if (!row) return hubJson({ error: "Unknown setting." }, 400);
      if (id && !(await TerminalDoc.exists({ _id: `discord_channels/${id}` }))) return hubJson({ error: "That channel isn't in Discord any more. Press Re-check." }, 400);
      await setCfg({ [path]: id });
      await hubAudit(who, "CORTANA CHANNEL SET", `${row[1]} → ${id ? "#" + (((await data(`discord_channels/${id}`)).name) ?? id) : "none"}`);
      return hubJson({ ok: true });
    }
    case "step": {
      const step = Math.max(1, Math.min(5, Number(body.step) || 1));
      await setCfg({ setupStep: step });
      return hubJson({ ok: true });
    }
    case "finish": {
      await setCfg({ setupDoneISO: now.toISOString(), setupStep: 5 });
      await hubAudit(who, "CORTANA SETUP FINISHED", "Setup Wizard completed");
      return hubJson({ ok: true });
    }
    case "autosync": {
      await setCfg({ autoSync: !!body.on });
      await hubAudit(who, "DISCORD AUTO-SYNC", body.on ? "ON (every 15 min)" : "OFF");
      return hubJson({ ok: true });
    }
    case "sync": {
      const id = Array.from(randomBytes(20), (x) => "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789"[x % 62]).join("");
      await TerminalDoc.create({ _id: `bot_jobs/${id}`, parent: "bot_jobs", docId: id, createTime: now, updateTime: now,
        data: { type: "sync.now", payload: { byName: a.displayName }, status: "pending", attempts: 0, requestedBy: a.uid, createdAtISO: now.toISOString() } });
      for (let n = 0; n < 20; n++) {
        await new Promise((r) => setTimeout(r, 1000));
        const j = (await TerminalDoc.findById(`bot_jobs/${id}`, { data: 1 }).lean())?.data as U | undefined;
        if (j?.status === "done") return hubJson({ ok: true });
        if (j?.status === "failed") return hubJson({ error: String(j.error || "Sync failed.") }, 500);
      }
      return hubJson({ error: "Cortana didn't answer in 20 seconds. Is she online?" }, 504);
    }
    case "staff": {
      const m = (body.map ?? {}) as Record<string, unknown>;
      const out: Record<string, string[]> = {};
      for (const r of STAFF) {
        const ids = (Array.isArray(m[r]) ? m[r] : []).map(String).filter((x) => roleIds.has(x as string)) as string[];
        out[r] = [...new Set(ids)].slice(0, 10);
      }
      await TerminalDoc.updateOne({ _id: "settings/discord_role_map" }, { $set: { ...Object.fromEntries(STAFF.map((r) => [`data.map.${r}`, out[r]])), updateTime: now }, $setOnInsert: { parent: "settings", docId: "discord_role_map", createTime: now } }, { upsert: true });
      await hubAudit(who, "STAFF ROLE MAP SAVED", STAFF.map((r) => `${r}: ${out[r]!.length}`).join(", "));
      return hubJson({ ok: true });
    }
    case "rolemap": {
      const clean = (o: unknown, keys: string[]) => Object.fromEntries(keys.map((k) => [k, String((o as U | null)?.[k] ?? "")]).filter(([, v]) => v && roleIds.has(v as string)));
      const ranks = clean(body.ranks, RANKS), units = clean(body.units, PLATOONS);
      await TerminalDoc.updateOne({ _id: "settings/discord_sync" }, { $set: { "data.ranks": ranks, "data.units": units, "data.updatedAtISO": now.toISOString(), updateTime: now }, $setOnInsert: { parent: "settings", docId: "discord_sync", createTime: now } }, { upsert: true });
      await hubAudit(who, "ROLE MAP SAVED", `${Object.keys(ranks).length} ranks, ${Object.keys(units).length} units`);
      return hubJson({ ok: true });
    }
    case "invite": {
      const v = String(body.url ?? "").trim();
      if (v && !INVITE_RE.test(v)) return hubJson({ error: "That doesn't look like a Discord invite link." }, 400);
      await TerminalDoc.updateOne({ _id: "settings/site" }, { $set: { "data.discord_invite": v, updateTime: now }, $setOnInsert: { parent: "settings", docId: "site", createTime: now } }, { upsert: true });
      await hubAudit(who, "SETTINGS SAVED", "Discord invite link changed");
      return hubJson({ ok: true });
    }
    case "webhooks": {
      const set: U = {};
      for (const [key, label] of HOOKS) {
        const v = String((body.hooks as U | undefined)?.[key] ?? "").trim();
        if (!v) continue;
        if (!HOOK_RE.test(v)) return hubJson({ error: `${label}: not a Discord webhook link.` }, 400);
        set[`data.${key}`] = v;
      }
      if (!Object.keys(set).length) return hubJson({ error: "Nothing to save — paste a new link first." }, 400);
      await TerminalDoc.updateOne({ _id: "settings/webhooks" }, { $set: { ...set, updateTime: now }, $setOnInsert: { parent: "settings", docId: "webhooks", createTime: now } }, { upsert: true });
      await hubAudit(who, "WEBHOOKS SAVED", `Replaced: ${Object.keys(set).map((k) => k.slice(5)).join(", ")}`);
      return hubJson({ ok: true });
    }
  }
  return hubJson({ error: "Unknown action." }, 400);
}
