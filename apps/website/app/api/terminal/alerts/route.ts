import { NextResponse, type NextRequest } from "next/server";
import { FsError, getActor } from "@/lib/terminal/fs";
import { alertAction, alertCentre, earlierAlerts } from "@/lib/alerts/core";

export const dynamic = "force-dynamic";
/** Alert Centre for the website Terminal. Same rules as /api/hub/alerts (lib/alerts/core.ts). */
const json = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: { "Cache-Control": "private, no-store" } });
async function who(req: NextRequest) {
  if (req.method !== "GET") { const o = req.headers.get("origin"); if (!o || o !== req.nextUrl.origin) return json({ error: "Bad origin" }, 403); }
  try { return await getActor(); }
  catch (e) { const c = e instanceof FsError ? e.code : "internal"; return json({ error: c }, c === "unauthenticated" ? 401 : 403); }
}
export async function GET(req: NextRequest) {
  const w = await who(req);
  if (w instanceof Response) return w;
  const earlier = req.nextUrl.searchParams.get("earlier");
  return json(earlier === null ? await alertCentre(w) : await earlierAlerts(w, earlier));
}
export async function POST(req: NextRequest) {
  const w = await who(req);
  if (w instanceof Response) return w;
  const r = await alertAction(w, ((await req.json().catch(() => null)) ?? {}) as Record<string, unknown>);
  return json(r, r.error ? 400 : 200);
}
