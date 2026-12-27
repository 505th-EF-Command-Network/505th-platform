/**
 * What one person may receive of a project. Pure (no database) so it can be tested.
 *   pending invite → only what the invite needs: name, category, status, who invited you, your role and your message.
 *                    No description, cover, tasks, images, comments, activity, notes, links, class name or other members.
 *                    Lists are sent empty (not left out) because older Hub versions expect them.
 *   in the team    → everything, but only the owner sees other people's invite messages and if they have seen the invite.
 */
type M = { uid: string; role: "editor" | "viewer"; status: "active" | "pending"; invitedBy: string; atISO: string; message?: string; seenISO?: string; remindedISO?: string };
type P = { description: string; cover: string; deadline: string; ownerUid: string; members: M[]; tasks: unknown[]; images: unknown[]; comments: unknown[]; activity: unknown[]; createdAtISO: string; updatedAtISO: string; cls?: string; notes?: string; links?: unknown[] };

export function viewFor<T extends P>(p: T, uid: string): T {
  if (p.ownerUid === uid) return p;
  const me = p.members.find((m) => m.uid === uid);
  if (!me || me.status === "pending")
    return { ...p, description: "", cover: "", deadline: "", members: me ? [me] : [], tasks: [], images: [], comments: [], activity: [], cls: "", notes: "", links: [], createdAtISO: me?.atISO ?? "", updatedAtISO: me?.atISO ?? "" };
  return { ...p, members: p.members.map((m) => (m.uid === uid || !(m.message || m.seenISO || m.remindedISO) ? m : { ...m, message: undefined, seenISO: undefined, remindedISO: undefined })) };
}

/** One reminder per hour, counted from the invite or the last reminder. Returns the minutes left (0 = you can remind now). */
export function remindWait(m: { atISO: string; remindedISO?: string }, now = Date.now()) {
  const last = Math.max(Date.parse(m.atISO) || 0, Date.parse(m.remindedISO ?? "") || 0);
  return Math.max(0, Math.ceil((last + 3_600_000 - now) / 60_000));
}

/** Project types. The first 11 and "Other" are the rows of the Roadmap picture. */
export const TYPES = ["Aux Mod", "Weapons", "Custom Armors", "Assets", "Zeus", "Website", "Hub", "Bot (Cortana)", "Mech Systems", "Logos & Brand", "Documentation", "Operations", "Training", "Recruitment", "Admin", "Other"];

/**
 * Finish or reopen a task. Finishing a main task finishes its sub-tasks. An open sub-task means its main task is open too.
 */
export function setDone(tasks: { id: string; parent: string | null; done: boolean; doneAtISO?: string | null }[], id: string, done: boolean, now: string) {
  const t = tasks.find((x) => x.id === id);
  if (!t) return;
  t.done = done; t.doneAtISO = done ? now : null;
  if (done) { for (const k of tasks) if (k.parent === id && !k.done) { k.done = true; k.doneAtISO = now; } return; }
  const main = t.parent ? tasks.find((x) => x.id === t.parent) : null;
  if (main?.done) { main.done = false; main.doneAtISO = null; }
}

/** The notes changed after this person started typing (and not to the same text). */
export const notesClash = (now: string | undefined, was: unknown, next: unknown) => (now ?? "") !== String(was ?? "") && (now ?? "") !== String(next ?? "");

/** A web link as it is saved, or "" when it is not one. Only http(s), no name:password in it, https:// is added when it is missing. */
export function cleanLink(raw: string) {
  try {
    const u = new URL(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`);
    return /^https?:$/.test(u.protocol) && u.hostname.includes(".") && !u.username && !u.password ? u.href : "";
  } catch { return ""; }
}
