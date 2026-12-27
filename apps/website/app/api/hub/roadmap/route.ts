import { getHubActor, hubJson } from "@/lib/hub/auth";
import { RoadError, listRoadmap, roadmapAction, type RoadWho } from "@/lib/roadmap/core";

export const dynamic = "force-dynamic";
export const maxDuration = 60;
/** Roadmap for the app. GET → points · POST {action,…}. Same rules as /api/terminal/roadmap. */
async function who(req: Request): Promise<RoadWho | null> {
  const a = await getHubActor(req);
  return a ? { uid: a.uid, name: a.displayName, role: a.role, access: a.access, source: "hub" } : null;
}
const fail = (e: unknown) => { if (e instanceof RoadError) return hubJson({ error: e.message }, e.status); console.error("[roadmap]", (e as Error).message); return hubJson({ error: "Something went wrong." }, 500); };

export async function GET(req: Request) {
  const w = await who(req);
  if (!w) return hubJson({ error: "unauthenticated" }, 401);
  try { return hubJson(await listRoadmap(w, new URL(req.url).searchParams.has("v2"))); } catch (e) { return fail(e); }
}
export async function POST(req: Request) {
  const w = await who(req);
  if (!w) return hubJson({ error: "unauthenticated" }, 401);
  const b = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  if (!b || typeof b !== "object") return hubJson({ error: "Bad request." }, 400);
  try { return hubJson(await roadmapAction(w, b, new URL(req.url).searchParams.has("v2"))); } catch (e) { return fail(e); }
}
