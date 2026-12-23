import { AuxError, auxModAction, listAuxMod, type AuxWho } from "@/lib/auxmod/core";
import { getHubActor, hubJson } from "@/lib/hub/auth";

export const dynamic = "force-dynamic";
export const maxDuration = 60;
/** Aux Mod Update for the app. GET → channel, role, history · POST {action: "post" | "edit",…}. Same rules as /api/terminal/auxmod. */
async function who(req: Request): Promise<AuxWho | null> {
  const a = await getHubActor(req);
  return a ? { uid: a.uid, role: a.role, access: a.access } : null;
}
const fail = (e: unknown) => { if (e instanceof AuxError) return hubJson({ error: e.message }, e.status); console.error("[auxmod]", (e as Error).message); return hubJson({ error: "Something went wrong." }, 500); };

export async function GET(req: Request) {
  const w = await who(req);
  if (!w) return hubJson({ error: "unauthenticated" }, 401);
  try { return hubJson(await listAuxMod(w)); } catch (e) { return fail(e); }
}
export async function POST(req: Request) {
  const w = await who(req);
  if (!w) return hubJson({ error: "unauthenticated" }, 401);
  const b = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  if (!b || typeof b !== "object") return hubJson({ error: "Bad request." }, 400);
  try { return hubJson(await auxModAction(w, b)); } catch (e) { return fail(e); }
}
