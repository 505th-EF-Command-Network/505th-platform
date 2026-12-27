/**
 * Put the 505th's history (history-list.ts) in the Project Tracker as finished projects, each with a point on the Roadmap.
 *
 *   npm run history -w @505th/migrate-firebase                                  (only shows what it would do)
 *   npm run history -w @505th/migrate-firebase -- --owner "Davy" --apply        (write)
 *   npm run history -w @505th/migrate-firebase -- --owner "Davy" --undo --apply (take them out again)
 *
 * Safety
 *   - Without --apply nothing is written.
 *   - Every project and point has a fixed id, so running it twice adds nothing twice. Nothing that exists is changed.
 *   - Points start on "Staff only". You choose on the Roadmap page what others may see.
 *   - --undo only deletes a project and its point when nobody changed either of them.
 *   - Needs MONGODB_URI, like the other tools here. It never prints it.
 */
import { TerminalDoc, connectDb, disconnectDb } from "@505th/db";
import { TYPES } from "../../../apps/website/lib/projects/view-core.ts";
import { HISTORY } from "./history-list.ts";

const val = (n: string) => { const i = process.argv.indexOf(`--${n}`); return i > -1 ? process.argv[i + 1] ?? "" : ""; };
const has = (n: string) => process.argv.includes(`--${n}`);
const DAY = /^\d{4}-\d{2}-\d{2}$/, MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** The documents of one line. at = the finish day, so the Tracker and the Roadmap show it in the right place. */
export function docsOf([key, done, type, title, about]: (typeof HISTORY)[number], uid: string) {
  if (!/^[a-z0-9-]{1,40}$/.test(key) || !DAY.test(done) || !TYPES.includes(type) || !title || title.length > 80) throw new Error(`Check this line in history-list.ts: ${key}`);
  const order = Date.parse(done) / 864e5 - 100_000; // by date, in front of the points that are there now
  const at = `${done}T12:00:00.000Z`, id = `hist-${key}`, rid = `p_${id}`, now = new Date(at);
  const doc = (parent: string, docId: string, data: Record<string, unknown>) => ({ _id: `${parent}/${docId}`, parent, docId, createTime: now, updateTime: now, data });
  return {
    project: doc("projects_v2", id, { title, description: about, cover: "", category: type, priority: "med", status: "done", deadline: done, privacy: "invite", ownerUid: uid, members: [], tasks: [], images: [], comments: [],
      activity: [{ atISO: at, icon: "✓", text: "Finished (from the Git history)" }], createdAtISO: at, updatedAtISO: at }),
    point: doc("roadmap", rid, { title, when: `${MONTHS[Number(done.slice(5, 7)) - 1]} ${done.slice(0, 4)}`, stage: "done", list: "staff", order, bullets: [], images: [], proj: id, tease: true, reveal: "", createdBy: uid, createdAtISO: at, updatedBy: uid, updatedAtISO: at }),
  };
}

export async function main() {
  const APPLY = has("apply"), UNDO = has("undo"), owner = val("owner");
  const keys = HISTORY.map((h) => h[0]);
  if (new Set(keys).size !== keys.length) throw new Error("Two lines in history-list.ts have the same key.");
  const list = [...HISTORY].sort((a, b) => a[1].localeCompare(b[1]));
  if (!UNDO) for (const h of list) { docsOf(h, "check"); console.log(`  ${h[1]}  ${h[2].padEnd(14)} ${h[3]}`); }
  console.log(`\n${list.length} finished projects.`);
  if (!owner) { console.log('Nothing written. To add them: npm run history -w @505th/migrate-firebase -- --owner "Davy" --apply'); return; }

  await connectDb();
  const who = (await TerminalDoc.find({ parent: "users", "data.callsign": owner, "data.role": { $in: ["developer", "commander"] } }, { docId: 1 }).lean()).map((u) => String(u.docId));
  if (who.length !== 1) throw new Error(`Found ${who.length} Developers or Commanders with the callsign "${owner}". There must be exactly one.`);
  let n = 0, kept = 0;
  const points = await TerminalDoc.countDocuments({ parent: "roadmap" });
  const all = list.map((h) => docsOf(h, who[0]!));
  const have = new Set((await TerminalDoc.find({ _id: { $in: all.flatMap((x) => [x.project._id, x.point._id]) } }, { _id: 1 }).lean()).map((d) => String(d._id)));
  const fresh = all.filter((x) => !have.has(x.point._id)).length;
  // The Roadmap page holds 200 points.
  if (!UNDO && points + fresh > 200) throw new Error(`The Roadmap has ${points} points and holds 200. Take ${points + fresh - 200} lines out of history-list.ts.`);
  const same = async (x: (typeof all)[number]) => !!(await TerminalDoc.exists({ _id: x.project._id, updateTime: x.project.updateTime })) && !!(await TerminalDoc.exists({ _id: x.point._id, updateTime: x.point.updateTime, "data.order": x.point.data.order }));
  for (const x of all) {
    const here = [x.project, x.point].filter((d) => have.has(d._id));
    if (UNDO) {
      if (!here.length) continue;
      if (!(await same(x))) { kept += here.length; continue; }
      if (APPLY) {
        // Both checks are in the delete itself. If someone changes the project right now, its point is put back.
        const gone = (await TerminalDoc.deleteOne({ _id: x.point._id, updateTime: x.point.updateTime, "data.order": x.point.data.order })).deletedCount;
        if (!gone || !(await TerminalDoc.deleteOne({ _id: x.project._id, updateTime: x.project.updateTime })).deletedCount) { if (gone) await TerminalDoc.create(x.point); kept += here.length; continue; }
      }
      n += here.length;
    } else {
      kept += here.length;
      for (const d of [x.project, x.point]) if (!have.has(d._id)) { if (APPLY) await TerminalDoc.create(d); n++; }
    }
  }
  const word = UNDO ? "deleted" : "added";
  console.log(APPLY ? `${n} documents ${word}.` : `${n} documents would be ${word}. Nothing written: add --apply.`);
  if (kept) console.log(UNDO ? `${kept} kept, because someone changed the project or its point.` : `${kept} were there already and stay as they are.`);
}
if (process.argv[1]?.replace(/\\/g, "/").endsWith("src/history.ts")) main().catch((e: Error) => { console.error(`✕ ${e.message}`); process.exitCode = 1; }).finally(() => disconnectDb().catch(() => {}));
