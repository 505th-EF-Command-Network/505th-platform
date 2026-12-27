import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { createElement, type CSSProperties, type ReactElement } from "react";
import { ImageResponse } from "next/og";
import type { Mark, Pic } from "./picture-core";

/**
 * ROADMAP PICTURE, the drawing (approved mock 2026-12-27, "505th Development Roadmap"). 1920 x 1080 PNG, made on the server.
 * What may be in it is decided in picture-core.ts. Shapes are one SVG, words are placed on top. Units are 1/100 of the width, as in the mock.
 */
const W = 1920, H = 1080, U = W / 100;
/** Icon per project type (24 x 24), the same as in the Project Tracker. "*" = filled. */
const ICON: Record<string, string> = {
  "Aux Mod": "M12 5a7 7 0 1 0 0 14a7 7 0 0 0 0-14zM12 9.5a2.5 2.5 0 1 0 0 5a2.5 2.5 0 0 0 0-5zM12 5V2M12 22v-3M5 12H2M22 12h-3M7 7L5 5M19 19l-2-2M17 7l2-2M5 19l2-2",
  Weapons: "*M1 9h14V8h2v1h6v2h-6l-1 1.5h-3L11.5 17H9l1-4.5H7L2.5 16H1z", "Custom Armors": "M8 3l1.5 4h5L16 3l3 2v6l-1.5 2v8h-11v-8L5 11V5zM8.5 13h7M8.5 17h7",
  Assets: "M12 2.5l4.5 2.5v5L12 12.5 7.5 10V5zM6.5 12l4.5 2.5v5L6.5 22 2 19.5v-5zM17.5 12l4.5 2.5v5L17.5 22 13 19.5v-5z", Zeus: "*M13.5 2L5 13.5h6L9.5 22 19 10h-6.5z",
  Website: "M12 2.5a9.5 9.5 0 1 0 0 19a9.5 9.5 0 0 0 0-19zM2.5 12h19M12 2.5c3 2.700 4.300 6 4.300 9.5S15 18.800 12 21.5C9 18.800 7.700 15.5 7.700 12S9 5.200 12 2.5z",
  Hub: "M12 3a2.5 2.5 0 1 0 0 5a2.5 2.5 0 0 0 0-5zM5 16a2.5 2.5 0 1 0 0 5a2.5 2.5 0 0 0 0-5zM19 16a2.5 2.5 0 1 0 0 5a2.5 2.5 0 0 0 0-5zM12 8v5l-5 3.5M12 13l5 3.5",
  "Bot (Cortana)": "M5 8h14v11H5zM12 8V4M9 12.5v2M15 12.5v2M2.5 12v4M21.5 12v4", "Mech Systems": "M8 3h8v6H8zM8 5H4.5v5L2.5 14M16 5h3.5v5l2 4M9.5 9L7 15v6H4M14.5 9L17 15v6h3",
  "Logos & Brand": "M4 20l1-5L16 4l4 4L9 19zM13.5 6.5l4 4", Documentation: "M12 6C9.5 4.300 6 4 3 4.5v14c3-.5 6.5-.2 9 1.5 2.5-1.700 6-2 9-1.5v-14c-3-.5-6.5-.2-9 1.5zM12 6v14",
  Operations: "M5 21V4M5 4h13l-3 4 3 4H5", Training: "M2 9l10-5 10 5-10 5zM6 11.5V17c3 2.5 9 2.5 12 0v-5.5", Recruitment: "M10 4a4 4 0 1 0 0 8a4 4 0 0 0 0-8zM3 21v-2a5 5 0 0 1 5-5h4a5 5 0 0 1 5 5v2M19 8v6M16 11h6", Admin: "M12 3l8 3v6c0 5-3.5 8-8 9.5C7.5 20 4 17 4 12V6z",
  Mod: "M12 2.5l8 4.5v10l-8 4.5-8-4.5V7zM4 7l8 4.5L20 7M12 11.5v10", Other: "*M4 4h6.5v6.5H4zM13.5 4H20v6.5h-6.5zM4 13.5h6.5V20H4zM13.5 13.5H20V20h-6.5z",
};
const C = { line: "#17c9e8", cyan: "#12dcf8", soft: "#8fe6f7", panel: "#04121f", red: "#ff3b3b", gold: "#f0b93a" };
const ST = { now: ["IN PROGRESS", "#5fe02a", "#0b2410", "#c9ffb0"], plan: ["PLANNED", "#2aa8e0", "#06202f", "#bfeaff"], hold: ["ON HOLD", "#f5b82e", "#2b2108", "#ffd873"], done: ["COMPLETED", "#a879f5", "#1c1130", "#d9c2ff"] } as const;
const KEY: [Mark, string][] = [["done", "Completed: live or released"], ["now", "In progress: working on it"], ["plan", "Planned: coming later"]];

type Box = [x: number, y: number, w: number, h: number];
const at = (x: number, y: number, s: number, vb: number, inner: string) => `<g transform="translate(${x} ${y}) scale(${s / vb})">${inner}</g>`;
/** A panel with cut corners: [top left, top right, bottom right, bottom left]. */
const panel = ([x, y, w, h]: Box, [a, b, c, d]: number[], line: string, fill: string, glow = true) =>
{
  const d1 = `M${x + a!} ${y}H${x + w - b!}L${x + w} ${y + b!}V${y + h - c!}L${x + w - c!} ${y + h}H${x + d!}L${x} ${y + h - d!}V${y + a!}z`;
  // The glow is a few wide, thin lines: a blur looks the same here and takes twice as long.
  return (glow ? [1.5, 1.1, .75, .45].map((s) => `<path d="${d1}" fill="none" stroke="${line}" stroke-opacity=".065" stroke-width="${s}"/>`).join("") : "") + `<path d="${d1}" fill="${fill}" stroke="${line}" stroke-width=".14"/>`;
};
const node = (x: number, col: string, dot: string) => `<circle cx="${x}" cy="9.5" r=".76" fill="#020a14" stroke="${col}" stroke-width=".22"/><circle cx="${x}" cy="9.5" r=".36" fill="${dot}"/>`;
const mark = (x: number, y: number, s: number, m: Mark) => at(x, y, s, 16, m === "more" ? '<path d="M8 3v10M3 8h10" stroke="#17d4f2" stroke-width="2.2"/>'
  : `<rect x="1.5" y="1.5" width="13" height="13" fill="${m === "done" ? "#5fe02a" : "none"}" stroke="${m === "done" ? "#5fe02a" : m === "now" ? "#17d4f2" : "#c3d3dc"}" stroke-width="1.8"/>${m === "done" ? '<path d="M4 8.3l2.8 2.8L12.2 5" fill="none" stroke="#04140a" stroke-width="2.2"/>' : m === "now" ? '<path d="M4 4h4v8H4z" fill="#17d4f2"/>' : ""}`);
const lock = (x: number, y: number, s: number, col: string, open: boolean) => at(x, y, s, 24, `<path d="M4 10.5h16V22H4z" fill="${col}"/><path d="M7.5 10.5V7a4.5 4.5 0 0 1 9 0${open ? "" : "v3.5"}" fill="none" stroke="${col}" stroke-width="2.4"/><path d="M12 14.5v3.5" stroke="#1b060a" stroke-width="2.2"/>`);
const sign = (x: number, y: number, d: string) => at(x, y, 1.7, 24, `<path d="${d}" fill="none" stroke="#17d4f2" stroke-width="2" stroke-linejoin="round"/>`);

const QX = [15.2, 32.05, 48.9, 65.75], SX = 82.6, TOP = 25.6;
const SIDE: Box[] = [[73.7, 22.75, 24.7, 7.5], [73.7, 31.15, 24.7, 10.3], [73.7, 42.35, 24.7, 9.75]];
const rowH = (n: number) => Math.min(2.6, 25.95 / Math.max(n, 1));

function shapes(p: Pic) {
  const red = p.secret.open ? "#e3ad2f" : C.red, rh = rowH(p.rows.length);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 100 56.25"><defs>
<radialGradient id="a" gradientUnits="userSpaceOnUse" cx="0" cy="0" r="1" gradientTransform="translate(55 0) scale(70 26)"><stop stop-color="#06304a"/><stop offset=".75" stop-color="#06304a" stop-opacity="0"/></radialGradient>
<radialGradient id="b" gradientUnits="userSpaceOnUse" cx="0" cy="0" r="1" gradientTransform="translate(100 56.25) scale(60 30)"><stop stop-color="#04283f"/><stop offset=".75" stop-color="#04283f" stop-opacity="0"/></radialGradient>
<clipPath id="h"><rect x="${SX + 1.1}" y="19.6" width="13.6" height="1.25"/></clipPath></defs>
<path d="M0 0h100v56.25H0z" fill="#020a14"/><path d="M0 0h100v56.25H0z" fill="url(#b)"/><path d="M0 0h100v56.25H0z" fill="url(#a)"/>
<path d="M0 8L8 0h7L0 15zM0 21L13 14.5h2L0 24z" fill="#07263b"/><path d="M0 26L15 14.5v3L0 29zM84 0h5l-4 4h-5zM91.5 0h4l-3 3h-4z" fill="#062137"/><path d="M62 56.25L100 18v16L78 56.25z" fill="#041322"/>
<path d="M16.5 8.25h60.8L79.9 5.65M0 14.2L2.5 11.7" fill="none" stroke="#17b4d2" stroke-width=".15"/><path d="M72.3 7.9l1-1h1.9l-1 1zM75 7.9l1-1h1.9l-1 1z" fill="#0c3a50"/><path d="M23.1 9.5H90.5" stroke="#17d4f2" stroke-width=".3"/>
<path d="M0 53.1h30.5l1.7 1.7h35.6l1.7-1.7H100V56.25H0z" fill="#04182a"/><path d="M0 53.1h30.5l1.7 1.7h35.6l1.7-1.7H100" fill="none" stroke="#17c9e8" stroke-width=".14"/>
<path d="M1.6 55.5l1.5-1.7h1.5l-1.5 1.7zM3.7 55.5l1.5-1.7h1.5l-1.5 1.7zM70.2 55.5l1.5-1.7H73l-1.5 1.7zM72.2 55.5l1.5-1.7H75l-1.5 1.7z" fill="#17d4f2"/>
<path d="M15.6 1.2h.22v6.2h-.22z" fill="#e3ad2f"/>${panel([79.4, 1.2, 19.2, 4.4], [0, .9, 0, 1.8], "#1689a6", C.panel, false)}
${p.quarters.map((q, i) => `${node(QX[i]! + 7.9, "#17d4f2", "#6df0ff")}${panel([QX[i]!, 10.7, 15.8, 11.2], [.8, 0, 1.2, .8], C.line, C.panel)}<path d="M${QX[i]! + 1.1} 14.74h13.6" stroke="#1c6379" stroke-width=".08"/>${q.items.map((m, j) => mark(QX[i]! + 1.1, 15.3 + j * 1.58, 1.15, m.mark)).join("")}`).join("")}
${node(90.5, red, p.secret.open ? "#ffd873" : "#ff5a5a")}${panel([SX, 10.7, 15.8, 11.2], [.8, 0, 1.2, .8], red, p.secret.open ? "#171204" : "#1b060a")}<path d="M${SX + 1.1} 14.74h13.6" stroke="${p.secret.open ? "#6b5316" : "#7a2026"}" stroke-width=".08"/>${lock(SX + 1.5, 11.5, 2.8, p.secret.open ? "#f5b82e" : "#ff4646", p.secret.open)}
${p.secret.open ? "" : `<g clip-path="url(#h)">${Array.from({ length: 16 }, (_, i) => `<path d="M${SX + i * 1.05} 20.85l.58-1.25h.7l-.58 1.25z" fill="${C.red}"/>`).join("")}</g>`}
${panel([1.5, 22.75, 71, 29.35], [1.2, 1.2, .8, .8], C.line, "#03101c")}<path d="M2.8 25.2l1-1.45h.9l-1 1.45zM4.4 25.2l1-1.45h.9l-1 1.45z" fill="#17d4f2"/>
${p.rows.map((r, i) => { const y = TOP + i * rh, m = y + rh / 2, d = ICON[r.type] ?? ICON.Other!, f = d[0] === "*", [, line, bg] = ST[r.status];
    return `<path d="M2.8 ${y}H71.2" stroke="#22809c" stroke-width=".1"/><path d="M3.5 ${m - .92}H8l-.7 1.84H2.8z" fill="#06263a" stroke="${C.line}" stroke-width=".12"/>${at(4.54, m - .86, 1.72, 24, `<path d="${f ? d.slice(1) : d}" fill="${f ? "#fff" : "none"}" stroke="#fff" stroke-width="2" stroke-linejoin="round"/>`)}
<path d="M43.05 ${m - .58}h14.9v1.16h-14.9z" fill="none" stroke="#b9d8e4" stroke-width=".1"/>${r.pct ? `<path d="M43.2 ${m - .43}h${(14.6 * r.pct) / 100}v.86h-${(14.6 * r.pct) / 100}z" fill="${line}"/>` : ""}<path d="M63.1 ${m - .75}h7.6l.5.75-.5.75h-7.6l-.5-.75z" fill="${bg}" stroke="${line}" stroke-width=".12"/>`; }).join("")}
${SIDE.map((b, i) => panel(b, [.8, .8, .8, .8], C.line, C.panel, false) + `<path d="M75.1 ${b[1] + 2.75}h21.9" stroke="#1c6379" stroke-width=".08"/>`).join("")}
${sign(75.1, 23.5, "M3 9.5v5h4l9 5v-15l-9 5zM7.5 14.5l1.5 6h3l-1-4.5M19.5 9a4 4 0 0 1 0 6")}${sign(75.1, 31.9, "M12 3l9 4.5-9 4.5-9-4.5zM3 12l9 4.5 9-4.5M3 16.5l9 4.5 9-4.5")}${sign(75.1, 43.1, "M5 3h14v18H5zM8.5 8h7M8.5 12h7M8.5 16h5")}
${KEY.map(([m], i) => mark(75.1, 34.35 + i * 1.6, 1.2, m)).join("")}${lock(75.1, 39.15, 1.2, p.secret.open ? "#f5b82e" : "#ff4646", p.secret.open)}</svg>`;
}

type T = { x: number; y: number; w: number; s: number; t: string; c?: string; a?: "center" | "right"; ox?: 700 | 800; b?: boolean; ls?: number };
/** One line of words: x, y = top left of its box, w = width (longer words end in …), s = size. */
const text = ({ x, y, w, s, t, c = "#fff", a, ox, b, ls = 0 }: T, i: number) => {
  const style: CSSProperties = { position: "absolute", left: x * U, top: y * U, width: w * U, height: s * 1.3 * U, display: "flex", alignItems: "center", justifyContent: a === "center" ? "center" : a === "right" ? "flex-end" : "flex-start", fontFamily: ox ? "Oxanium" : "Rajdhani", fontWeight: ox ?? (b ? 700 : 600), fontSize: s * U, lineHeight: 1.3, letterSpacing: ls * U, color: c };
  return createElement("div", { key: i, style }, createElement("span", { style: { maxWidth: "100%", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" } }, t));
};
function words(p: Pic): T[] {
  const s = p.secret, warm = s.open ? "#ffd873" : "#ff5555", rh = rowH(p.rows.length);
  return [
    { x: 17.2, y: .6, w: 60, s: 1.6, t: "505TH EXPEDITIONARY FORCE", c: C.gold, ox: 700, ls: .42 }, { x: 17.2, y: 2.1, w: 12, s: 3.7, t: "505TH", ox: 800 }, { x: 29.7, y: 2.1, w: 49, s: 3.7, t: "DEVELOPMENT ROADMAP", c: C.cyan, ox: 800 },
    { x: 17.2, y: 6.6, w: 60, s: 1.05, t: "PROJECTS  |  MODS  |  SYSTEMS  |  TOOLS  |  COMMUNITY  |  OPERATIONS", c: "#d3e4ee", ls: .24 },
    { x: 80, y: 1.95, w: 17.6, s: 1.05, t: "505TH COMMAND NETWORK", a: "right", ox: 700, ls: .1 }, { x: 80, y: 3.45, w: 17.6, s: 1, t: p.kind === "patreon" ? "PATREON SUPPORTERS" : "PROJECT TRACKER", c: p.kind === "patreon" ? "#ffd873" : C.soft, a: "right", ox: 700, ls: .1 },
    { x: 1.5, y: 15.3, w: 12.4, s: 1.05, t: "UPDATED", c: C.soft, a: "center", ox: 700, ls: .2 }, { x: 1, y: 16.8, w: 13.4, s: 1.5, t: p.updated, a: "center", ox: 700 },
    ...p.quarters.flatMap((q, i): T[] => [{ x: QX[i]!, y: 11, w: 15.8, s: 1.7, t: q.name, a: "center", ox: 700 }, { x: QX[i]!, y: 13.05, w: 15.8, s: 1.15, t: q.months, c: "#b8dbe8", a: "center" }, ...q.items.map((m, j): T => ({ x: QX[i]! + 2.85, y: 15.04 + j * 1.58, w: 12.4, s: 1.28, t: m.text, c: "#f2f8fb" }))]),
    { x: SX + 4.3, y: 11.35, w: 10.6, s: 1.55, t: s.title, c: warm, a: "center", ox: 700 }, { x: SX + 4.3, y: 13.05, w: 10.6, s: 1.05, t: s.when, a: "center", ox: 700 },
    ...s.lines.map((t, i): T => ({ x: SX + .8, y: 15.1 + i * 1.6, w: 14.2, s: 1.28, t, c: s.open ? "#fff3d6" : "#fbe9ea", a: "center" })), ...(s.foot ? [{ x: SX + .8, y: 19.95, w: 14.2, s: 1.15, t: s.foot, c: "#ffd873", a: "center" } as T] : []),
    { x: 7.6, y: 23.35, w: 30, s: 1.75, t: "PROJECT PROGRESS", ox: 700 }, { x: 45, y: 23.85, w: 26.2, s: 1, t: p.more ? `${p.rows.length} OF ${p.rows.length + p.more} TYPES SHOWN` : "FROM THE PROJECT TRACKER", c: C.soft, a: "right", ox: 700, ls: .08 },
    ...p.rows.flatMap((r, i): T[] => { const m = TOP + (i + .5) * rh, y = (z: number) => m - z * .65; return [{ x: 9.2, y: y(1.25), w: 12.4, s: 1.25, t: r.type.toUpperCase(), ox: 700 }, { x: 22, y: y(1.25), w: 20.2, s: 1.25, t: r.info, c: "#cfe0ea" }, { x: 58, y: y(1.3), w: 3.8, s: 1.3, t: `${r.pct}%`, a: "right", ox: 700 }, { x: 62.6, y: y(1.12), w: 8.6, s: 1.12, t: ST[r.status][0], c: ST[r.status][3], a: "center", b: true }]; }),
    ...(p.rows.length ? [] : [{ x: 2.8, y: 35.5, w: 68.4, s: 1.5, t: "No projects to show yet", c: "#a9c2cf", a: "center" } as T]),
    { x: 77.6, y: 23.4, w: 19, s: 1.45, t: "DEVELOPMENT UPDATE", ox: 700 }, { x: 75.1, y: 25.95, w: 22, s: 1.3, t: "Work goes on across the 505th mods,", c: "#dbe9f1" }, { x: 75.1, y: 27.5, w: 22, s: 1.3, t: "tools, Hub, website and bot.", c: "#dbe9f1" },
    { x: 77.6, y: 31.8, w: 19, s: 1.45, t: "ROADMAP KEY", ox: 700 }, ...[...KEY.map(([, t]) => t), p.secret.open ? "Unlocked: Patreon only" : "Classified: Patreon only"].map((t, i): T => ({ x: 77.1, y: 34.1 + i * 1.6, w: 20.5, s: 1.3, t, c: "#e8f1f7" })),
    { x: 77.6, y: 43, w: 19, s: 1.45, t: "NOTES", ox: 700 }, ...["Dates can change after testing.", "Progress is correct on the update day.", "Thank you for supporting the 505th."].map((t, i): T => ({ x: 75.1, y: 45.35 + i * 1.85, w: 22.4, s: 1.3, t: `• ${t}`, c: "#e8f1f7" })),
    { x: 7.7, y: 53.85, w: 40, s: 1.1, t: "505TH COMMAND NETWORK", c: "#d3e4ee", ox: 700, ls: .3 }, { x: 60, y: 53.85, w: 38.4, s: 1.1, t: "DEVELOP / BUILD / TEST / DEPLOY", c: "#d3e4ee", a: "right", ox: 700, ls: .14 },
  ];
}

/** Fonts + logo: lib/roadmap/assets (the website and Cortana start in different folders). Read once. */
let files: Promise<{ logo: string; fonts: { name: string; weight: 600 | 700 | 800; style: "normal"; data: Buffer }[] }> | null = null;
const load = () => (files ??= (async () => {
  const get = async (f: string) => { for (const d of [["lib"], ["..", "website", "lib"], ["apps", "website", "lib"]]) { const b = await readFile(join(process.cwd(), ...d, "roadmap", "assets", f)).catch(() => null); if (b) return b; } throw new Error(`${f} is missing`); };
  const font = async (name: string, weight: 600 | 700 | 800) => ({ name, weight, style: "normal" as const, data: await get(`${name.toLowerCase()}-${weight}.ttf`) });
  return { logo: `data:image/png;base64,${(await get("logo.png")).toString("base64")}`, fonts: await Promise.all([font("Oxanium", 700), font("Oxanium", 800), font("Rajdhani", 600), font("Rajdhani", 700)]) };
})().catch((e) => { files = null; throw e; }));

export async function drawPicture(p: Pic): Promise<Buffer> {
  const { logo, fonts } = await load();
  const img = (src: string, x: number, y: number, w: number, h: number): ReactElement => createElement("img", { key: src.length, src, width: w, height: h, style: { position: "absolute", left: x, top: y } });
  const page = createElement("div", { style: { display: "flex", position: "relative", width: W, height: H, background: "#020a14" } },
    img(`data:image/svg+xml;base64,${Buffer.from(shapes(p)).toString("base64")}`, 0, 0, W, H), img(logo, 1.5 * U, .7 * U, 12.4 * U, 12.4 * U), ...words(p).map(text));
  return Buffer.from(await new ImageResponse(page, { width: W, height: H, fonts }).arrayBuffer());
}
