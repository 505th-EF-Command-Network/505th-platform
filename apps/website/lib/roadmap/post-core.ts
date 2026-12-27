/**
 * ROADMAP rules without the database (approved mock 2026-12-22), tested in post-core.test.ts.
 * Lists: staff = staff only · surprise = hidden until the reveal (may show as CLASSIFIED) · sup = Patreon supporters · all = everyone (also in the public picture).
 * Supporters have no page: they only see what Cortana posts in #patreon-net. So nothing from "staff" or "surprise" may reach a post.
 */
export type Stage = "done" | "now" | "next" | "later";
export type List = "staff" | "surprise" | "sup" | "all";
/** Patreon supporters see their own list and what everyone sees. */
export const forSup = (l: List) => l === "sup" || l === "all";
export type Point = {
  title: string; when: string; stage: Stage; list: List; order: number; bullets: { text: string; done: boolean }[]; images: string[]; proj: string;
  /** surprise only: show a CLASSIFIED line, and the day (YYYY-MM-DD, unit time PST) it moves to Supporters by itself. */
  tease: boolean; reveal: string; createdBy: string; createdAtISO: string; updatedBy: string; updatedAtISO: string;
  /** The type of the finished project this point had. It was deleted, and the picture still counts it. */
  type?: string;
  /** Written right before the linked project is deleted. Only used when that project is not there any more. */
  gone?: { stage?: Stage; when?: string; type: string; off: boolean };
  sentHash?: string; sentAtISO?: string;
};
export type PostPoint = Pick<Point, "title" | "when" | "stage" | "list" | "bullets" | "images" | "tease"> & { id: string; pct: number | null };
/** pic = this post shows the Roadmap picture with this fingerprint (in place of image). */
export type Embed = { title: string; description: string; image: string; pic?: string };

export const STAGES: [Stage, string][] = [["now", "Working on now"], ["next", "Next"], ["later", "In the future"], ["done", "Finished"]];
const RANK: Record<Stage, number> = { done: 0, now: 1, next: 2, later: 3 };
export const byRoute = (a: { stage: Stage; order: number }, b: { stage: Stage; order: number }) => RANK[a.stage] - RANK[b.stage] || a.order - b.order;

/** Discord formatting and @mentions stay plain text, so the post looks like the preview. Links keep working. */
const plain = (s: string) => s.split(/(https?:\/\/\S+)/).map((x, i) => (i % 2 ? x : esc1(x))).join("");
const esc1 = (s: string) => s.replace(/[\\*_~`|>#\[\]]/g, "\\$&").replace(/@/g, "@\u200b").replace(/<(?=[@#:a-z/])/gi, "<\u200b");
const line = (p: PostPoint) => `**${plain(p.title)}**${p.stage !== "done" && p.pct !== null ? `: ${p.pct}% done` : ""}${p.stage !== "done" && p.when ? ` · ${plain(p.when)}` : ""}`;
/** Also how Cortana finds the pinned post again. */
export const PIN_TITLE = "505th Roadmap";
const MAX = 3900; // Discord allows 4096
/** Whole lines only, up to Discord's limit. */
function fit(lines: string[], max: number) {
  const out: string[] = []; let n = 0;
  for (const l of lines) { if (n + l.length + 1 > max) { out.push("…"); break; } out.push(l); n += l.length + 1; }
  return out.join("\n").trim();
}

/** Too long for one post? Then points would be missing from it. */
export const tooLong = (e: Embed | null) => !!e && e.description.endsWith("\n…");
/** A new update: your message + the points you picked. Points that supporters may not see are never used. */
export function buildUpdate(points: PostPoint[], ids: string[], message: string): Embed {
  const pick = points.filter((p) => forSup(p.list) && ids.includes(p.id));
  const lines = STAGES.flatMap(([s, name]) => { const l = pick.filter((p) => p.stage === s); return l.length ? ["", `__${name}__`, ...l.map((p) => `• ${line(p)}`)] : []; });
  return { title: "505th Roadmap Update", description: fit([...plain(message.trim()).split("\n"), ...lines], MAX), image: pick.find((p) => p.images[0])?.images[0] ?? "" };
}
/** The pinned post: the whole roadmap supporters may see, with bullet points. Surprises only as CLASSIFIED (if that is switched on). */
export function buildPinned(points: PostPoint[]): Embed {
  const lines = STAGES.flatMap(([s, name]) => {
    const l = points.filter((p) => p.stage === s && forSup(p.list));
    return l.length ? ["", `__${name}__`, ...l.flatMap((p) => [`• ${line(p)}`, ...p.bullets.map((b) => `\u2003${b.done ? "✓" : "–"} ${plain(b.text)}`)])] : [];
  });
  const n = points.filter((p) => p.list === "surprise" && p.tease).length;
  if (n) lines.push("", "__Classified__", `◇ ${n === 1 ? "1 surprise is" : `${n} surprises are`} coming`);
  return { title: PIN_TITLE, description: fit(lines, MAX) || "Nothing to show yet.", image: "" };
}
/** The post for everyone in #announcements: your message and the public picture. It names no points itself. */
export const buildPublic = (year: number, note: string): Embed => ({ title: `505th Development Roadmap ${year}`, description: plain(note.trim()), image: "" });
/** What an update shows of a point: when it differs from the last one sent, the point is "Changed". Bullet points are only in the pinned post. */
export const publicText = (p: PostPoint) => JSON.stringify([p.title, p.when, p.stage, p.images[0] ?? "", p.pct]);
