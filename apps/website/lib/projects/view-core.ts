/**
 * What one person may receive of a project. Pure (no database) so it can be tested.
 *   pending invite → only what the invite needs: name, category, status, who invited you, your role and your message.
 *                    No description, cover, tasks, images, comments, activity or other members.
 *                    Lists are sent empty (not left out) because older Hub versions expect them.
 *   in the team    → everything, but only the owner sees other people's invite messages.
 */
type M = { uid: string; role: "editor" | "viewer"; status: "active" | "pending"; invitedBy: string; atISO: string; message?: string };
type P = { description: string; cover: string; deadline: string; ownerUid: string; members: M[]; tasks: unknown[]; images: unknown[]; comments: unknown[]; activity: unknown[]; createdAtISO: string; updatedAtISO: string };

export function viewFor<T extends P>(p: T, uid: string): T {
  if (p.ownerUid === uid) return p;
  const me = p.members.find((m) => m.uid === uid);
  if (!me || me.status === "pending")
    return { ...p, description: "", cover: "", deadline: "", members: me ? [me] : [], tasks: [], images: [], comments: [], activity: [], createdAtISO: me?.atISO ?? "", updatedAtISO: me?.atISO ?? "" };
  return { ...p, members: p.members.map((m) => (m.uid === uid || !m.message ? m : { ...m, message: undefined })) };
}
