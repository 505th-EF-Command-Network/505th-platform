/**
 * AUX MOD UPDATE (approved mock 2026-12-23). One function for the Hub page and the website page.
 *   card   → #mod-updates (Cortana Setup → Aux Mod Updates), never pings, stays.
 *   notice → #announcements, pings the Mod Updates role, deletes itself after 24 h.
 * Every card is saved in auxmod_posts/<id>, so "Edit post" can change the same message (no new ping).
 * Jobs: auxmod.post { form, notice, ping } · auxmod.edit { id, seen, form }. Access "bot" (Developer / Commander), checked again here.
 */
import { join } from "node:path";
import {
  AttachmentBuilder, ChannelType, ContainerBuilder, MediaGalleryBuilder, MediaGalleryItemBuilder, MessageFlags, PermissionFlagsBits,
  SeparatorBuilder, TextDisplayBuilder, type Client, type GuildTextBasedChannel,
} from "discord.js";
import { z } from "zod";
import { TerminalDoc } from "@505th/db";
import { cleanForm, problem, textsOf, type AuxForm } from "../../website/lib/auxmod/post-core.ts";
import { uidAllowed } from "./access.ts";
import { env } from "./env.ts";
import { log } from "./log.ts";
import { auditLog, cortanaSettings } from "./util.ts";
import { PermanentJobError, registerJob } from "./worker.ts";

const MOD_UPDATES = "1336876606270210159"; // #mod-updates, used when Cortana Setup has no channel yet
const MOD_ROLE = "1382495478176026716"; // @Mod Updates, same
const P = "auxmod_posts";
const ASSETS = join(import.meta.dirname, "..", "assets");
const BANNER = "auxmod-banner.png";
const DAY = 24 * 3600_000;

type Who = { name: string; id: string };
/** What a job has already done. A second try (restart, lost answer) goes on from here, so nothing is posted or pinged twice. */
type Step = { at?: number; messageId?: string; channelId?: string; url?: string; saved?: boolean; noticeAt?: number; noticeId?: string; noticeChannel?: string; noticeDone?: boolean };
type Run = { key: string; step: Step; save: (s: Step) => Promise<unknown> };
/** pending = the version is taken, but the card is not confirmed yet (no messageId). An edit to another version takes that one with data.nextVersion. */
type Rec = AuxForm & { pending?: boolean; nextVersion?: string; channelId: string; messageId: string; jumpUrl: string; at: number; atISO: string; byName: string; editedAtISO?: string; editJob?: string };

/** One at a time: two people posting the same version in the same moment can't both get through. */
let queue: Promise<unknown> = Promise.resolve();
function inTurn<T>(fn: () => Promise<T>): Promise<T> {
  const r = queue.then(fn, fn);
  queue = r.catch(() => {});
  return r;
}

/** The 505th logo in the footer: this message type has no footer picture, so it is an emoji that belongs to Cortana's app (no server slot). */
let logo = "";
async function footerLogo(client: Client<true>) {
  if (logo) return logo;
  try {
    const all = await client.application.emojis.fetch();
    const e = all.find((x) => x.name === "logo505") ?? (await client.application.emojis.create({ attachment: join(ASSETS, "logo-emoji.png"), name: "logo505" }));
    logo = `<:logo505:${e.id}> `;
  } catch (e) { log.warn(`Aux Mod: no footer logo (${(e as Error).message})`); }
  return logo;
}

async function card(client: Client<true>, f: AuxForm, at: number) {
  const text = (t: string) => new TextDisplayBuilder().setContent(t);
  const [head, ...sections] = textsOf(f);
  const c = new ContainerBuilder().setAccentColor(0x00d9ff)
    .addMediaGalleryComponents(new MediaGalleryBuilder().addItems(new MediaGalleryItemBuilder().setURL(`attachment://${BANNER}`).setDescription("505th Expeditionary Force, Aux Mod Update")))
    .addTextDisplayComponents(text(head));
  for (const s of sections) c.addSeparatorComponents(new SeparatorBuilder()).addTextDisplayComponents(text(s));
  c.addSeparatorComponents(new SeparatorBuilder()).addTextDisplayComponents(text(`-# ${await footerLogo(client)}505th Mod Team • <t:${Math.floor(at / 1000)}:f>`));
  return { components: [c], files: [new AttachmentBuilder(join(ASSETS, BANNER), { name: BANNER })], flags: MessageFlags.IsComponentsV2 as const, allowedMentions: { parse: [] } };
}

/** A text channel in the 505th server where Cortana has these permissions, or a clear reason why not. */
async function open(client: Client<true>, id: string, name: string, need: [bigint, string][]): Promise<GuildTextBasedChannel> {
  const ch = await client.channels.fetch(id).catch((e: { code?: unknown }) => { if (typeof e.code === "number") return null; throw e; }); // a number = Discord said no; anything else = no answer, try again
  if (!ch || !("guildId" in ch) || ch.guildId !== env.AUTHORISED_GUILD_ID || ![ChannelType.GuildText, ChannelType.GuildAnnouncement].includes(ch.type) || !("send" in ch)) throw new PermanentJobError(`Cortana can't open ${name}. Check it in Cortana Setup`);
  const can = ch.permissionsFor(client.user), missing = need.filter(([p]) => !can?.has(p)).map(([, l]) => l);
  if (missing.length) throw new PermanentJobError(`Cortana needs ${missing.join(" + ")} in #${ch.name}`);
  return ch as GuildTextBasedChannel;
}
const F = PermissionFlagsBits;
const VIEW: [bigint, string] = [F.ViewChannel, "View Channel"], SEND: [bigint, string] = [F.SendMessages, "Send Messages"];
/** Discord said no (4xx) → trying again won't help. Anything else is unclear → the job runs again. */
function refused(e: Error & { code?: unknown; status?: number }): never {
  if (typeof e.code === "number" && Number(e.status) >= 400 && Number(e.status) < 500 && e.status !== 429) throw new PermanentJobError(`Discord refused: ${e.message}`);
  throw e;
}
const gone = (e: { code?: unknown }) => { if (e.code === 10008 || e.code === 10003) return null; throw e; }; // Unknown Message / Unknown Channel
async function find(client: Client<true>, r: Pick<Rec, "channelId" | "messageId">) {
  const ch = await client.channels.fetch(r.channelId).catch(gone);
  if (!ch || !("guildId" in ch) || ch.guildId !== env.AUTHORISED_GUILD_ID || !("messages" in ch)) return null;
  return ch.messages.fetch({ message: r.messageId, force: true }).catch(gone);
}
const markDeleted = (id: unknown) => TerminalDoc.updateOne({ _id: String(id) }, { $set: { "data.deletedAtISO": new Date().toISOString(), updateTime: new Date() } });

const free = (id: unknown) => TerminalDoc.deleteOne({ _id: String(id), "data.pending": true });

/** A version can be posted once. If its card was deleted in Discord, it can be posted again. */
async function mustBeNew(client: Client<true>, version: string, ownId: string) {
  const same = await TerminalDoc.find({ parent: P, $or: [{ "data.version": version }, { "data.nextVersion": version }], "data.deletedAtISO": { $exists: false }, _id: { $ne: `${P}/${ownId}` } }, { docId: 1, data: 1 }).lean();
  for (const d of same) {
    const r = d.data as unknown as Rec;
    if (r.pending) {
      if (Date.now() - r.at < 15 * 60_000) throw new PermanentJobError(`Version ${version} is being posted right now. Look again in a few minutes`);
      // That job gave up long ago. Its steps tell if the card did go out: then finish its history, else the version is free.
      const st = ((await TerminalDoc.findById(`bot_jobs/${d.docId}`, { data: 1 }).lean())?.data as { step?: Step } | undefined)?.step;
      if (!st?.messageId) { await free(d._id); continue; }
      Object.assign(r, { channelId: st.channelId, messageId: st.messageId, jumpUrl: st.url, atISO: new Date(r.at).toISOString() });
      delete r.pending;
      await TerminalDoc.updateOne({ _id: d._id }, { $set: { data: r, updateTime: new Date() } });
    }
    if (await find(client, r)) throw new PermanentJobError(`Version ${version} is already posted. Use "Edit post" in History to change it`);
    await markDeleted(d._id);
  }
}
/** Cortana-only delayed delete (a job without requestedBy — the website can't make these). One per notice, so doing it again is safe. */
async function deleteLater(key: string, channelId: string, messageId: string) {
  const id = `auxdel_${key}`, now = new Date();
  await TerminalDoc.updateOne({ _id: `bot_jobs/${id}` }, { $setOnInsert: { parent: "bot_jobs", docId: id, createTime: now, updateTime: now,
    data: { type: "message.deleteLater", status: "pending", attempts: 0, createdAtISO: now.toISOString(), runAtISO: new Date(+now + DAY).toISOString(), payload: { channelId, messageId } } } }, { upsert: true });
}
function checked(raw: unknown): AuxForm {
  const f = cleanForm(raw), bad = problem(f);
  if (bad) throw new PermanentJobError(bad.replace(/\.$/, ""));
  return f;
}

export function postAuxMod(client: Client<true>, input: { form: unknown; notice: boolean; ping: boolean }, who: Who, run: Run): Promise<{ url: string; warn: string }> {
  return inTurn(async () => {
    const f = checked(input.form), key = run.key;
    const step: Step = { ...run.step }, save = (s: Step) => { Object.assign(step, s); return run.save(step); };
    const s = await cortanaSettings();

    // The same nonce makes Discord itself refuse a second copy, but only for a few minutes.
    const unclear = (at?: number) => !!at && Date.now() - at > 120_000;
    if (!step.messageId) {
      if (unclear(step.at)) { await free(`${P}/${key}`); throw new PermanentJobError("Look in #mod-updates if the card is there. If not, post it again"); }
      const ch = await open(client, String(s.aux?.channelId || MOD_UPDATES), "the Aux Mod channel", [VIEW, SEND, [F.AttachFiles, "Attach Files"], [F.ReadMessageHistory, "Read Message History"]]);
      await mustBeNew(client, f.version, key);
      await save({ at: step.at ?? Date.now() });
      // Take the version before sending. If this job must try again, nobody else can post the same version in between.
      const now = new Date();
      await TerminalDoc.updateOne({ _id: `${P}/${key}` }, { $setOnInsert: { parent: P, docId: key, createTime: now, updateTime: now, data: { ...f, pending: true, at: step.at!, byName: who.name, by: who.id } } }, { upsert: true });
      const msg = await ch.send({ ...(await card(client, f, step.at!)), nonce: key.slice(0, 24), enforceNonce: true }).catch(refused)
        .catch(async (e: Error) => { if (e instanceof PermanentJobError) await free(`${P}/${key}`); throw e; });
      await save({ messageId: msg.id, channelId: ch.id, url: msg.url });
      log.info(`Aux Mod update V ${f.version} posted by ${who.name}.`);
    }
    // Its own step: if the database fails here, the next try saves the history without posting the card again.
    if (!step.saved) {
      const now = new Date();
      const data: Rec & { by: string } = { ...f, channelId: step.channelId!, messageId: step.messageId!, jumpUrl: step.url!, at: step.at!, atISO: new Date(step.at!).toISOString(), byName: who.name, by: who.id };
      // Only fills in the reservation. If an earlier try did that already, somebody may have edited the post since: leave it alone.
      const filled = await TerminalDoc.updateOne({ _id: `${P}/${key}`, "data.pending": true }, { $set: { data, updateTime: now } });
      if (!filled.matchedCount) await TerminalDoc.updateOne({ _id: `${P}/${key}` }, { $setOnInsert: { parent: P, docId: key, createTime: now, updateTime: now, data } }, { upsert: true });
      await save({ saved: true });
      await auditLog("AUX MOD UPDATE", `V ${f.version}`, who.name);
    }

    // The card is up and saved. A clear "no" about the notice is only a warning. A lost answer = try again (the nonce stops a second notice).
    let warn = "";
    if (input.notice && !step.noticeDone) {
      try { warn = await notice(); } catch (e) {
        if (!(e instanceof PermanentJobError)) throw new Error(`The card is posted, but the notice is not finished (${(e as Error).message}). Look in the announcements channel`);
        warn = `The card is posted, but not the notice: ${e.message}`;
      }
    }
    return { url: step.url!, warn };

    async function notice(): Promise<string> {
      let after = "";
      if (!step.noticeId) {
        if (unclear(step.noticeAt)) return "The card is posted. Cortana restarted before the notice was finished: look in the announcements channel if it is there";
        if (!s.announce?.channelId) throw new PermanentJobError("no announcements channel in Cortana Setup");
        const ch = await open(client, String(s.announce.channelId), "the announcements channel", [VIEW, SEND]);
        // "No ping" in Cortana Setup is an empty text. Only when it was never set does the usual role count.
        const roleId = input.ping ? String(s.aux?.pingRoleId ?? MOD_ROLE) : "", role = roleId ? ch.guild.roles.cache.get(roleId) : null;
        await save({ noticeAt: step.noticeAt ?? Date.now() });
        const m = await ch.send({
          content: `# Aux Mod Update V ${f.version}\n${role ? `<@&${role.id}> check` : "Check"} ${step.url} for full details.`,
          allowedMentions: { parse: [], roles: role ? [role.id] : [] }, nonce: `n${key.slice(0, 23)}`, enforceNonce: true,
        }).catch(refused);
        if (roleId && !role) after = "Posted, but nobody was pinged: the ping role in Cortana Setup no longer exists";
        else if (role && !role.mentionable && !ch.permissionsFor(client.user)?.has(F.MentionEveryone)) after = `Posted, but nobody was pinged: allow @${role.name} to be mentioned, or give Cortana Mention Everyone`;
        // The notice is out. If saving that fails, go on: it must still get its delete time.
        await save({ noticeId: m.id, noticeChannel: m.channelId }).catch((e: Error) => log.warn(`Aux Mod notice not saved: ${e.message}`));
      }
      await deleteLater(key, step.noticeChannel!, step.noticeId!); // fails → the job runs again and plans it then
      await save({ noticeDone: true }).catch((e: Error) => log.warn(`Aux Mod notice not saved: ${e.message}`));
      return after;
    }
  });
}

/** Changes the same message in #mod-updates. seen = the version of the post that the editor was looking at. */
export function editAuxMod(client: Client<true>, input: { id: string; seen: string; form: unknown }, who: Who, key: string): Promise<{ url: string; warn: string }> {
  return inTurn(async () => {
    const f = checked(input.form), _id = `${P}/${input.id}`;
    const r = (await TerminalDoc.findById(_id, { data: 1 }).lean())?.data as unknown as Rec | undefined;
    if (!r) throw new PermanentJobError("That post is not in the history");
    if (r.editJob === key) return { url: r.jumpUrl, warn: "" }; // this job did it already, only its answer got lost
    if ((r.editedAtISO ?? r.atISO) !== input.seen) throw new PermanentJobError("Someone else edited this post. Copy your text, then open it again");
    await mustBeNew(client, f.version, input.id);
    const msg = await find(client, r);
    if (!msg) { await markDeleted(_id); throw new PermanentJobError("That card was deleted in Discord"); }
    if (msg.author.id !== client.user.id) throw new PermanentJobError("Cortana can only edit her own posts");
    // Already taken by an earlier try? Then the card may show the new version already, so a refusal now must not free it.
    const takes = f.version !== r.version && r.nextVersion !== f.version;
    if (takes) await TerminalDoc.updateOne({ _id }, { $set: { "data.nextVersion": f.version } });
    await msg.edit({ ...(await card(client, f, r.at)), attachments: [] }).catch(refused) // attachments [] = swap the old banner for the new one
      .catch(async (e: Error) => { if (takes && e instanceof PermanentJobError) await TerminalDoc.updateOne({ _id }, { $unset: { "data.nextVersion": 1 } }); throw e; });
    const now = new Date();
    await TerminalDoc.updateOne({ _id }, { $set: { ...Object.fromEntries(Object.entries(f).map(([k, v]) => [`data.${k}`, v])), "data.editedAtISO": now.toISOString(), "data.editedByName": who.name, "data.editJob": key, updateTime: now }, $unset: { "data.nextVersion": 1 } });
    await auditLog("AUX MOD UPDATE EDITED", r.version === f.version ? `V ${f.version}` : `V ${r.version} → V ${f.version}`, who.name);
    return { url: r.jumpUrl, warn: "" };
  });
}

const PostP = z.object({ form: z.unknown(), notice: z.boolean(), ping: z.boolean() });
const EditP = z.object({ id: z.string().regex(/^[A-Za-z0-9]{10,40}$/), seen: z.string().max(40), form: z.unknown() });
export function startAuxMod() {
  const who = async (uid: unknown): Promise<Who> => {
    const a = await uidAllowed(uid, "bot");
    if (!a.ok) throw new PermanentJobError("Only Developer and Commander can post Aux Mod updates");
    return { name: a.name, id: String(uid) };
  };
  registerJob("auxmod.post", async (job, client) => {
    const by = await who(job.data.requestedBy), p = PostP.safeParse(job.data.payload);
    if (!p.success) throw new PermanentJobError("Invalid Aux Mod update");
    const step = (job.data as { step?: Step }).step ?? {};
    return postAuxMod(client, { form: p.data.form, notice: p.data.notice, ping: p.data.ping }, by, { key: job._id.split("/").pop()!, step, save: (s) => TerminalDoc.updateOne({ _id: job._id }, { $set: { "data.step": s } }) });
  }, true);
  registerJob("auxmod.edit", async (job, client) => {
    const by = await who(job.data.requestedBy), p = EditP.safeParse(job.data.payload);
    if (!p.success) throw new PermanentJobError("Invalid Aux Mod edit");
    return editAuxMod(client, { id: p.data.id, seen: p.data.seen, form: p.data.form }, by, job._id);
  }, true);
}
