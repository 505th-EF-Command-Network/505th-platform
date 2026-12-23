import { NextResponse, type NextRequest } from "next/server";
import { AuxError, auxModAction, listAuxMod, type AuxWho } from "@/lib/auxmod/core";
import { FsError, getActor } from "@/lib/terminal/fs";

export const dynamic = "force-dynamic";
export const maxDuration = 60;
/** Aux Mod Update for the website Terminal. Same rules as /api/hub/auxmod (lib/auxmod/core.ts). */
const json = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: { "Cache-Control": "private, no-store" } });
async function who(req: NextRequest): Promise<AuxWho | Response> {
  if (req.method !== "GET") { const o = req.headers.get("origin"); if (!o || o !== req.nextUrl.origin) return json({ error: "Bad origin" }, 403); }
  try {
    const a = await getActor();
    return { uid: a.uid, role: a.role, access: a.access };
  } catch (e) { const c = e instanceof FsError ? e.code : "internal"; return json({ error: c }, c === "unauthenticated" ? 401 : 403); }
}
const fail = (e: unknown) => { if (e instanceof AuxError) return json({ error: e.message }, e.status); console.error("[auxmod]", (e as Error).message); return json({ error: "Something went wrong." }, 500); };

export async function GET(req: NextRequest) {
  const w = await who(req);
  if (w instanceof Response) return w;
  try { return json(await listAuxMod(w)); } catch (e) { return fail(e); }
}
export async function POST(req: NextRequest) {
  const w = await who(req);
  if (w instanceof Response) return w;
  const b = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  if (!b || typeof b !== "object") return json({ error: "Bad request." }, 400);
  try { return json(await auxModAction(w, b)); } catch (e) { return fail(e); }
}
