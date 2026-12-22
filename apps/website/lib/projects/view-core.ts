/**
 * What one person may receive of a project. Pure (no database) so it can be tested.
 *   pending invite → only what the invite needs: name, category, status, who invited you, your role and your message.
 *                    No description, cover, tasks, images, comments, activity or other members.
 *                    Lists are sent empty (not left out) because older Hub versions expect them.
 *   in the team    → everything, but only the owner sees other people's invite messages and if they have seen the invite.
 */
type M = { uid: string; role: "editor" | "viewer"; status: "active" | "pending"; invitedBy: string; atISO: string; message?: string; seenISO?: string; remindedISO?: string };
type P = { description: string; cover: string; deadline: string; ownerUid: string; members: M[]; tasks: unknown[]; images: unknown[]; comments: unknown[]; activity: unknown[]; createdAtISO: string; updatedAtISO: string };

export function viewFor<T extends P>(p: T, uid: string): T {
  if (p.ownerUid === uid) return p;
  const me = p.members.find((m) => m.uid === uid);
  if (!me || me.status === "pending")
    return { ...p, description: "", cover: "", deadline: "", members: me ? [me] : [], tasks: [], images: [], comments: [], activity: [], createdAtISO: me?.atISO ?? "", updatedAtISO: me?.atISO ?? "" };
  return { ...p, members: p.members.map((m) => (m.uid === uid || !(m.message || m.seenISO || m.remindedISO) ? m : { ...m, message: undefined, seenISO: undefined, remindedISO: undefined })) };
}

/** One reminder per hour, counted from the invite or the last reminder. Returns the minutes left (0 = you can remind now). */
export function remindWait(m: { atISO: string; remindedISO?: string }, now = Date.now()) {
  const last = Math.max(Date.parse(m.atISO) || 0, Date.parse(m.remindedISO ?? "") || 0);
  return Math.max(0, Math.ceil((last + 3_600_000 - now) / 60_000));
}
