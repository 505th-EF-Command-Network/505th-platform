/**
 * Channel + role lists for the website's pickers (Send Message, Events, Info Posts, Role Map).
 * Written to `discord_channels/<id>`, `discord_roles/<id>` and `discord_emojis/<id>`; old ones are removed.
 */
import { ChannelType, PermissionFlagsBits, type Client } from "discord.js";
import { TerminalDoc } from "@505th/db";
import { env } from "./env.ts";
import { log } from "./log.ts";

const TYPE: Partial<Record<ChannelType, string>> = {
  [ChannelType.GuildText]: "text", [ChannelType.GuildAnnouncement]: "announcement", [ChannelType.GuildVoice]: "voice",
  [ChannelType.GuildStageVoice]: "stage", [ChannelType.GuildCategory]: "category", [ChannelType.GuildForum]: "forum",
};

async function replaceAll(parent: string, docs: { id: string; data: Record<string, unknown> }[]) {
  const now = new Date();
  if (docs.length) {
    await TerminalDoc.bulkWrite(docs.map((d) => ({
      updateOne: { filter: { _id: `${parent}/${d.id}` }, update: { $set: { parent, docId: d.id, data: d.data, updateTime: now }, $setOnInsert: { createTime: now } }, upsert: true },
    })));
  }
  await TerminalDoc.deleteMany({ parent, docId: { $nin: docs.map((d) => d.id) } });
}

type Change = { kind: "added" | "renamed" | "removed" | "left" | "joined"; what: "channel" | "role" | "member"; text: string; id: string };
const SYNC_DOC = "bot_status/discord_sync";

/** Names by id for what was saved last time (used to list what changed). */
async function prevNames(parent: string) {
  const docs = await TerminalDoc.find({ parent }, { docId: 1, "data.name": 1 }).lean();
  return new Map((docs as { docId: string; data?: { name?: string } }[]).map((d) => [String(d.docId), String(d.data?.name ?? "")]));
}
function diff(prev: Map<string, string>, now: { id: string; data: { name: string } }[], what: "channel" | "role", pre: string): Change[] {
  const out: Change[] = [];
  const ids = new Set(now.map((x) => x.id));
  for (const x of now) {
    const old = prev.get(x.id);
    if (old === undefined) out.push({ kind: "added", what, id: x.id, text: pre + x.data.name });
    else if (old !== x.data.name) out.push({ kind: "renamed", what, id: x.id, text: `${pre}${old} → ${pre}${x.data.name}` });
  }
  for (const [id, name] of prev) if (!ids.has(id)) out.push({ kind: "removed", what, id, text: pre + name });
  return out;
}

/** by = who started it: "Auto", "Discord change", "Start-up" or a staff name (Hub → Discord Sync, 1 Dec). */
export async function syncGuild(client: Client<true>, by = "Start-up") {
  const guild = client.guilds.cache.get(env.AUTHORISED_GUILD_ID);
  if (!guild) return;
  const [prevCh, prevRoles, prevDoc] = await Promise.all([prevNames("discord_channels"), prevNames("discord_roles"), TerminalDoc.findById(SYNC_DOC, { data: 1 }).lean()]);
  const prev = (prevDoc?.data ?? {}) as { members?: { id: string; name: string }[]; history?: unknown[]; leftAt?: Record<string, string> };
  const me = guild.members.me;
  const channels = [...guild.channels.cache.values()].map((c) => ({
    id: c.id,
    data: {
      name: c.name,
      type: TYPE[c.type] ?? "other",
      parentName: c.parent?.name ?? null,
      position: "rawPosition" in c ? c.rawPosition : 0,
      botCanSend: !!me && c.isTextBased() && !!c.permissionsFor(me)?.has([PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages]),
      isPublic: !c.isThread() && !!c.permissionsFor(guild.roles.everyone)?.has(PermissionFlagsBits.ViewChannel), // Discord Lockdown picker (19 Nov)
    },
  }));
  const roles = [...guild.roles.cache.values()]
    .filter((r) => r.id !== guild.id)
    .map((r) => ({
      id: r.id,
      data: { name: r.name, color: r.hexColor, position: r.position, managed: r.managed, members: r.members.size, botCanAssign: !!me && !r.managed && r.position < me.roles.highest.position },
    }));
  // Members list for Hub → Discord Link (id + names only). Bots skipped.
  const members = [...guild.members.cache.values()].filter((m) => !m.user.bot).map((m) => ({ id: m.id, name: m.user.username, display: m.displayName }));
  const changes: Change[] = [...diff(prevCh, channels, "channel", "#"), ...diff(prevRoles, roles, "role", "@")];
  if (prev.members?.length) {
    const before = new Map(prev.members.map((m) => [m.id, m.name]));
    const nowIds = new Set(members.map((m) => m.id));
    for (const [id, name] of before) if (!nowIds.has(id)) changes.push({ kind: "left", what: "member", id, text: name });
    for (const m of members) if (!before.has(m.id)) changes.push({ kind: "joined", what: "member", id: m.id, text: m.name });
  }
  // When each account left the server (Hub → Discord Connections → Members Connection). Removed again if they rejoin.
  const leftAt: Record<string, string> = { ...(prev.leftAt ?? {}) };
  const nowISO = new Date().toISOString();
  for (const c of changes) if (c.kind === "left") leftAt[c.id] = nowISO;
  for (const m of members) delete leftAt[m.id];
  await replaceAll("discord_channels", channels);
  await replaceAll("discord_roles", roles);
  const emojis = [...guild.emojis.cache.values()].filter((e) => e.available !== false && e.name)
    .map((e) => ({ id: e.id, data: { name: e.name!, animated: !!e.animated, url: e.imageURL({ size: 64 }) } }));
  await replaceAll("discord_emojis", emojis);
  const at = new Date();
  const counts = { channels: channels.length, roles: roles.length, members: members.length };
  const keep = changes.length ? changes.slice(0, 60) : null; // an empty run keeps the last list of changes on screen
  const history = [{ atISO: at.toISOString(), by, changes: changes.length }, ...(Array.isArray(prev.history) ? prev.history : [])].slice(0, 20);
  await TerminalDoc.updateOne({ _id: SYNC_DOC }, {
    $set: { parent: "bot_status", docId: "discord_sync", updateTime: at, "data.atISO": at.toISOString(), "data.by": by, "data.counts": counts, "data.members": members, "data.history": history, "data.leftAt": leftAt,
      ...(keep ? { "data.changes": keep, "data.changesAtISO": at.toISOString() } : {}) },
    $setOnInsert: { createTime: at },
  }, { upsert: true });
  log.info(`Synced ${channels.length} channels, ${roles.length} roles, ${emojis.length} emoji.`);
}

let timer: NodeJS.Timeout | undefined;
/** Debounced re-sync after channel / role changes. */
export function scheduleSync(client: Client) {
  clearTimeout(timer);
  timer = setTimeout(() => client.isReady() && void syncGuild(client, "Discord change").catch((e) => log.error("Sync failed", e)), 3000);
}

/** Auto-sync every 15 min unless turned off in Hub → Discord Sync (settings/cortana.autoSync). Joins / leaves don't fire a channel or role event. */
export function startAutoSync(client: Client<true>) {
  setInterval(async () => {
    const on = ((await TerminalDoc.findById("settings/cortana", { "data.autoSync": 1 }).lean().catch(() => null))?.data as { autoSync?: boolean } | undefined)?.autoSync;
    if (on !== false) await syncGuild(client, "Auto").catch((e) => log.error("Auto sync failed", e));
  }, 15 * 60_000);
}
