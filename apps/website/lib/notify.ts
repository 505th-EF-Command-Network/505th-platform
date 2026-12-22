import { randomBytes } from "node:crypto";
import { TerminalDoc } from "@505th/db";

/**
 * Save one 🔔 alert (notifications/<uid>/items/<id>). Tries twice and says if it worked — alerts used to fail silently.
 * event = what happened ("project.invited", "note.shared" …), so nobody has to guess from the title.
 * projectId / noteId = what to open when the alert is clicked. Old Hub versions ignore the extra fields.
 */
export type AlertData = { type: string; title: string; body: string; event?: string; projectId?: string; taskId?: string; noteId?: string; fromUid?: string; read?: boolean; muted?: boolean };

const autoId = () => Array.from(randomBytes(20), (b) => "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789"[b % 62]).join("");

export async function saveAlert(uid: string, a: AlertData): Promise<boolean> {
  const id = autoId(), now = new Date(), parent = `notifications/${uid}/items`;
  let last: unknown;
  for (let i = 0; i < 2; i++) {
    try {
      await TerminalDoc.create({ _id: `${parent}/${id}`, parent, docId: id, createTime: now, updateTime: now, data: { read: false, ...a, createdAt: now } });
      return true;
    } catch (e) {
      if ((e as { code?: number }).code === 11000) return true; // the first try did save
      last = e;
    }
  }
  console.error(`[alerts] not saved for ${uid} (${a.event ?? a.type}):`, (last as Error)?.message);
  return false;
}
