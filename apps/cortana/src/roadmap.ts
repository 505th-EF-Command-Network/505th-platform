/**
 * ROADMAP (approved mock 2026-12-22). Website → bot_jobs "roadmap.post" → Cortana posts in #patreon-net, where only
 * Patreon supporters (role "Office of Naval Intelligence") can read.
 *   update = a new post with the points that were picked (optional ping) · pinned = one post with the whole roadmap, edited every time.
 * Checked again here: Commander / Developer only and not older than 1 hour. Cortana builds the post from the live points right
 * before posting and refuses if it differs from the preview, so a point that was hidden again can't slip through.
 * Also: every minute, surprises whose reveal date has come move to Supporters. That posts nothing; Commander + Developer get a 🔔 alert.
 */
import { ChannelType, EmbedBuilder, PermissionFlagsBits, type Client, type GuildTextBasedChannel, type Message } from "discord.js";
import { z } from "zod";
import { TerminalDoc } from "@505th/db";
import { build } from "../../website/lib/roadmap/load.ts";
import { PIN_TITLE, type Embed } from "../../website/lib/roadmap/post-core.ts";
import { uidIsBoss } from "./access.ts";
import { env } from "./env.ts";
import { log } from "./log.ts";
import { autoId } from "./util.ts";
import { PermanentJobError, registerJob } from "./worker.ts";

const CHANNEL = "1394581227033460737"; // #patreon-net
const ONI = "1333137947276349470"; // Office of Naval Intelligence = pays on Patreon
const LOGO = "https://www.505expeditionaryforce.com/images/logo.png";
const PINNED = "roadmap_state/pinned";

const Payload = z.object({ ids: z.array(z.string().regex(/^[A-Za-z0-9_-]{1,64}$/)).max(100), message: z.string().max(1500), post: z.boolean(), ping: z.boolean(), pin: z.boolean(), updateHash: z.string(), pinnedHash: z.string() });
type Step = { at?: number; url?: string; sent?: { id: string; hash: string }[] };
const card = (e: Embed, small: string, at = Date.now()) => new EmbedBuilder().setColor(0xc9a227).setTitle(e.title).setDescription(e.description).setImage(e.image || null).setFooter({ text: small, iconURL: LOGO }).setTimestamp(at);
const CHANGED = "The roadmap changed after the preview. Check the new preview and send it again";

async function post(job: { _id: string; data: { payload?: Record<string, unknown>; requestedBy?: string } }, client: Client<true>) {
  if (!(await uidIsBoss(job.data.requestedBy))) throw new PermanentJobError("Only Commander and Developer can send roadmap updates");
  // The text is in roadmap_state/<ref>, because other staff can read jobs.
  const { ref, untilISO } = (job.data.payload ?? {}) as { ref?: unknown; untilISO?: unknown };
  const r = Payload.safeParse((await TerminalDoc.findById(`roadmap_state/${String(ref ?? "")}`, { data: 1 }).lean())?.data);
  if (!r.success) throw new PermanentJobError("Invalid update. Send it again");
  const p = r.data;
  // step = what may be done already (Cortana restarted, or the answer from Discord got lost): the same update is never posted twice.
  const step = (job.data as { step?: Step }).step ?? {};
  if (!step.url && !(Date.parse(String(untilISO)) > Date.now())) throw new PermanentJobError("This update waited too long for Cortana. Send it again");

  const ch = await client.channels.fetch(CHANNEL).catch(() => null);
  if (!ch || !("guildId" in ch) || ch.guildId !== env.AUTHORISED_GUILD_ID || ![ChannelType.GuildText, ChannelType.GuildAnnouncement].includes(ch.type) || !("send" in ch)) throw new PermanentJobError("Cortana can't open #patreon-net. Give Cortana View Channel there");
  const can = ch.permissionsFor(client.user), F = PermissionFlagsBits;
  if (!can?.has([F.ViewChannel, F.SendMessages, F.EmbedLinks])) throw new PermanentJobError("Cortana can't post in #patreon-net. Give Cortana Send Messages and Embed Links there");
  const to = ch as GuildTextBasedChannel, warn: string[] = [];
  const set = (v: Record<string, unknown>) => TerminalDoc.updateOne({ _id: job._id }, { $set: v });
  let url = step.url ?? "";

  if (p.post) {
    let sent = step.sent ?? [];
    // An earlier try may have reached Discord. That post has step.at as its time, so it can be found: look in the messages from that moment on.
    if (!url && step.at) {
      if (!can.has(F.ReadMessageHistory)) throw new PermanentJobError("Look in #patreon-net if the update is there. Give Cortana Read Message History there, then send it again");
      const near = await to.messages.fetch({ limit: 100, after: String((BigInt(step.at - 5 * 60_000) - 1420070400000n) << 22n) }); // a Discord id made from a time, 5 min early (clocks differ)
      url = near.find((m) => m.author.id === client.user.id && Date.parse(m.embeds[0]?.timestamp ?? "") === step.at)?.url ?? "";
      if (!url && near.size >= 100) throw new PermanentJobError("Look in #patreon-net if the update is there. If not, send it again"); // too busy to be sure
    }
    if (!url) {
      // Built from the live points right now, and only posted if it is the same as the preview.
      const x = await build(p), at = Date.now();
      if (!x.update || x.missing || x.updateHash !== p.updateHash || (p.pin && x.pinnedHash !== p.pinnedHash)) throw new PermanentJobError(CHANGED);
      sent = x.sent;
      await set({ "data.step": { at, sent } });
      const msg = await to.send({ content: p.ping ? `<@&${ONI}>` : undefined, embeds: [card(x.update, "505th Expeditionary Force · Thank you for your support", at)], allowedMentions: { parse: [], roles: p.ping ? [ONI] : [] }, nonce: p.updateHash.slice(0, 24), enforceNonce: true }) // same nonce = Discord itself refuses a second copy
        .catch(async (e: Error & { code?: unknown; status?: number }) => {
          // Discord said no (4xx) → nothing was posted. Anything else is unclear → the job runs again and looks for the post first.
          if (typeof e.code !== "number" || !(Number(e.status) >= 400 && Number(e.status) < 500)) throw e;
          await TerminalDoc.updateOne({ _id: job._id }, { $unset: { "data.step": 1 } });
          throw new PermanentJobError(`Discord refused: ${e.message}`);
        });
      url = msg.url;
      if (p.ping && !ch.guild.roles.cache.get(ONI)?.mentionable && !can.has(F.MentionEveryone)) warn.push("Discord didn't ping anyone: allow the ONI role to be mentioned, or give Cortana Mention Everyone");
    }
    await set({ "data.step.url": url });
    for (const s of sent) await TerminalDoc.updateOne({ _id: `roadmap/${s.id}` }, { $set: { "data.sentHash": s.hash, "data.sentAtISO": new Date().toISOString() } });
  }
  if (p.pin) await pin().catch((e: Error) => { if (!url) throw e; warn.push(`The pinned roadmap was not updated: ${e.message}`); });
  if (!url) throw new PermanentJobError("Nothing was posted");
  log.info(`Roadmap update posted in #${ch.name}.`);
  return { url, warn: warn.length ? `${p.post ? "Sent" : "Done"}, but: ${warn.join(". ")}.` : "" };

  async function pin() {
    if (!can!.has(F.ReadMessageHistory)) throw new PermanentJobError("give Cortana Read Message History in #patreon-net");
    const id = String(((await TerminalDoc.findById(PINNED, { data: 1 }).lean())?.data as { messageId?: string } | undefined)?.messageId ?? "");
    // Only "Unknown Message" means it was deleted. Any other error must not make a second roadmap post.
    let msg: Message<true> | null = id ? await to.messages.fetch(id).catch((x: { code?: number }) => { if (x.code === 10008) return null; throw x; }) : null;
    // No saved id (first time, or saving it failed): look for the post itself before making a new one.
    msg ??= (await to.messages.fetch({ limit: 100 })).find((m) => m.author.id === client.user.id && m.embeds[0]?.title === PIN_TITLE) ?? null;
    // Checked last, right before writing: a point that was hidden a moment ago must not be shown.
    const x = await build({ ...p, post: false });
    if (!x.pinned || x.pinnedHash !== p.pinnedHash) throw new PermanentJobError(CHANGED);
    const embeds = [card(x.pinned, "505th Expeditionary Force · Updated")];
    msg = msg ? await msg.edit({ embeds }) : await to.send({ embeds, allowedMentions: { parse: [] }, nonce: x.pinnedHash.slice(0, 24), enforceNonce: true });
    url ||= msg.url;
    const now = new Date();
    if (msg.id !== id) await TerminalDoc.updateOne({ _id: PINNED }, { $setOnInsert: { parent: "roadmap_state", docId: "pinned", createTime: now }, $set: { updateTime: now, "data.messageId": msg.id } }, { upsert: true });
    if (!msg.pinned) await msg.pin().catch(() => warn.push("The roadmap post is there, but not pinned: give Cortana Pin Messages in #patreon-net, or pin it yourself"));
  }
}

/** Today in unit time (PST). */
const unitDay = () => new Date().toLocaleDateString("en-CA", { timeZone: "America/Los_Angeles" });
async function reveal() {
  const due = await TerminalDoc.find({ parent: "roadmap", "data.list": "surprise", "data.reveal": { $gt: "", $lte: unitDay() } }, { docId: 1, "data.title": 1, "data.reveal": 1 }).lean();
  for (const d of due) {
    const x = (d as { data?: { title?: string; reveal?: string } }).data ?? {}, now = new Date();
    const r = await TerminalDoc.updateOne({ _id: d._id, "data.list": "surprise", "data.reveal": x.reveal }, { $set: { "data.list": "sup", "data.reveal": "", updateTime: now } });
    if (!r.modifiedCount) continue;
    const bosses = await TerminalDoc.find({ parent: "users", "data.role": { $in: ["commander", "developer"] }, "data.suspended": { $ne: true } }, { docId: 1 }).lean();
    for (const b of bosses) {
      const id = autoId(), parent = `notifications/${b.docId}/items`;
      await TerminalDoc.create({ _id: `${parent}/${id}`, parent, docId: id, createTime: now, updateTime: now, data: { type: "roadmap", event: "roadmap.revealed", read: false, title: `Roadmap: "${String(x.title ?? "Point").slice(0, 80)}" can be shown now`, body: "It is on the Supporters list. Send an update to tell them.", createdAt: now } })
        .catch((e: Error) => log.warn(`Roadmap alert not saved: ${e.message}`));
    }
    log.info("Roadmap: a surprise reached its reveal date.");
  }
}

export function startRoadmap() {
  registerJob("roadmap.post", post);
  let busy = false;
  const t = setInterval(() => { if (busy) return; busy = true; reveal().catch((e) => log.warn(`Roadmap: ${(e as Error).message}`)).finally(() => (busy = false)); }, 60_000);
  return () => clearInterval(t);
}
