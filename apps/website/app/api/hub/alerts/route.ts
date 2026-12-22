import { getHubActor, hubJson } from "@/lib/hub/auth";
import { alertAction, alertCentre, earlierAlerts } from "@/lib/alerts/core";

export const dynamic = "force-dynamic";

/** Alert Centre for the app. GET → the 3 levels · GET ?earlier=<cursor> → older read alerts (empty cursor = newest). */
export async function GET(req: Request) {
  const a = await getHubActor(req);
  if (!a) return hubJson({ error: "unauthenticated" }, 401);
  const earlier = new URL(req.url).searchParams.get("earlier");
  return hubJson(earlier === null ? await alertCentre(a) : await earlierAlerts(a, earlier));
}
/** POST { ids } or { all: true } → mark your own alerts as read · { phoneEv } → phone switches. */
export async function POST(req: Request) {
  const a = await getHubActor(req);
  if (!a) return hubJson({ error: "unauthenticated" }, 401);
  const r = await alertAction(a, ((await req.json().catch(() => null)) ?? {}) as Record<string, unknown>);
  return hubJson(r, r.error ? 400 : 200);
}
