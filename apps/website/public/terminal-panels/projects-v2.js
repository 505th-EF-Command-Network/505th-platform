/**
 * WORKSPACE → PROJECT TRACKER v4 (approved mock 2026-12-27) — website Terminal. Same page as the Hub (pages/Projects.tsx).
 * Same data + rules as the Hub app: everything goes through /api/terminal/projects (lib/projects/core.ts).
 * Own menu on the left (scopes + project types), "Main menu" brings back the normal one. NEEDS YOU · status filters · List / Details / Board.
 * Details: tasks + sub-tasks, pictures, discussion (@ tags), links, activity. Right side: information, roadmap, notes, people.
 * 🔒 Private (owner only) or 👥 Invite only. Owner / Editor / Viewer. Alerts go to the 🔔 bell — no Discord DMs.
 */
import { addCss, ask, esc, mountPanel, notify, onReady, uploadImage } from "./_common.js";

const ROOT = "projV4", API = "/api/terminal/projects?v4";
const PRI = { high: ["▲ HIGH", "#ff4d4d"], med: ["■ MED", "#f59e0b"], low: ["▼ LOW", "#7d8a99"] };
/** label · line colour · text colour · bar colour */
const STAT = { active: ["Active", "var(--ok)", "var(--ok)", "var(--ok)"], planning: ["Planning", "#3a9bd0", "#7cc4ea", "#3a9bd0"], hold: ["On hold", "var(--am)", "var(--am)", "var(--am)"], done: ["Done", "#8b93f8", "#a9affa", "#8b93f8"], cancel: ["Cancelled", "var(--bad)", "var(--bad)", "#7d8a99"] };
const GROUPS = Object.keys(STAT);
const ROLE = { owner: "var(--am)", editor: "#00d9ff", viewer: "#93a1b0", pending: "var(--am)" };
const ROAD = { staff: "Staff only", surprise: "Surprise, hidden until the reveal", sup: "Patreon only", all: "Everyone" };
const STAGE = { done: "Finished", now: "Working on now", next: "Next", later: "Future" }, TO_STAGE = { active: "now", planning: "next", hold: "later", done: "done", cancel: "later" };
const SCOPES = { all: "All projects", mine: "My projects", shared: "Shared with me", task: "Assigned to me", star: "Starred" };
const MODS = ["Aux Mod", "Weapons", "Custom Armors", "Assets", "Zeus", "Mech Systems", "Mod"]; // types with an Arma class name
/** Icon per project type (24 x 24). "*" = filled. */
const ICON = {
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
const UI = { tasks: "M4 4h16v16H4zM8 12l3 3 5-6", pics: "M3 5h18v14H3zM3 16l5-5 4 4 3-3 6 5", talk: "M4 4h16v12H10l-5 4v-4H4z", links: "M10 14l4-4M9 8l3-3a4 4 0 0 1 6 6l-3 3M15 16l-3 3a4 4 0 0 1-6-6l3-3", log: "M12 3a9 9 0 1 0 0 18a9 9 0 0 0 0-18zM12 7v5l4 2",
  info: "M12 3a9 9 0 1 0 0 18a9 9 0 0 0 0-18zM12 11v6M12 7v1", notes: "M5 3h14v18H5zM8.5 8h7M8.5 12h7M8.5 16h5", map: "M3 6l6-3 6 3 6-3v15l-6 3-6-3-6 3zM9 3v15M15 6v15", team: "M9 4a4 4 0 1 0 0 8a4 4 0 0 0 0-8zM2 21v-2a5 5 0 0 1 5-5h4a5 5 0 0 1 5 5v2M16 4.5a4 4 0 0 1 0 7M18 14.5a5 5 0 0 1 4 4.5v2" };
const svg = (d, z = 20) => { const f = d[0] === "*"; return `<svg viewBox="0 0 24 24" width="${z}" height="${z}" aria-hidden="true" fill="${f ? "currentColor" : "none"}" stroke="currentColor" stroke-width="${z > 26 ? 1.7 : 2}" stroke-linejoin="round"><path d="${f ? d.slice(1) : d}"></path></svg>`; };
const COLS = ["#00d9ff", "#22e07a", "#f59e0b", "#8b93f8", "#f472b6", "#2dd4bf", "#fb923c"];

let D = null, hot = null, open = null, scope = "all", type = "", stat = "all", q = "", tf = "all", tab = "tasks", ed = "", add = "", busy = false, root = null, poll = null, runNo = 0, want = null, shown = null, missed = false, allTasks = false, view = "details", own = true;
const saved = (k) => { try { return localStorage.getItem(k); } catch { return null; } }, keep = (k, v) => { try { localStorage.setItem(k, v); } catch { /* storage off */ } };
if (["list", "board"].includes(saved("pj:view4"))) view = saved("pj:view4");
own = saved("pj:menu") !== "main";
let allTypes = saved("pj:types") === "open"; // the list of types in the menu: minimised until you open it
const mineClosed = () => live().filter((p) => p.myRole === "owner" && closed(p));
const drafts = new Map(); // unfinished text per project
const draft = (id) => { if (!drafts.has(id)) drafts.set(id, { title: "", sub: "", cm: "", tags: [], url: "", urlName: "", notes: null, was: "" }); return drafts.get(id); };
let E = null; // the open ⋯ box of a task: what you changed, not saved yet
const today = () => new Date().toLocaleDateString("en-CA", { timeZone: "Europe/London" });
const day = (d) => (d ? new Date(`${d}T12:00:00`).toLocaleDateString("en-GB", { day: "numeric", month: "short", ...(d.slice(0, 4) === today().slice(0, 4) ? {} : { year: "numeric" }) }) : "");
const ago = (iso) => { const m = Math.round((Date.now() - Date.parse(iso)) / 60000); return m < 1 ? "now" : m < 60 ? `${m} min` : m < 1440 ? `${Math.round(m / 60)} h` : `${Math.round(m / 1440)} d`; };
const ini = (n) => (String(n).replace(/^[A-Za-z0-9]+\.\s*/, "").replace(/["“”]/g, "").match(/\b\w/g) || ["?"]).slice(0, 2).join("").toUpperCase();
const name = (uid) => D?.people.find((x) => x.uid === uid)?.name || "Unknown";
const col = (uid) => COLS[[...String(uid)].reduce((s, c) => s + c.charCodeAt(0), 0) % COLS.length];
const av = (uid, s = 24) => `<i class="pt-av av" title="${esc(name(uid))}" style="width:${s}px;height:${s}px;font-size:${Math.round(s * 0.4)}px;background:${col(uid)}">${esc(ini(name(uid)))}</i>`;
const joined = (m) => (m.joinedISO && Date.now() - Date.parse(m.joinedISO) < 7 * 864e5 ? `Joined ${ago(m.joinedISO)} ago · `.replace("now ago", "just now") : "");
const inviteText = (m) => (m.seenISO ? `Seen ${ago(m.seenISO)} ago, no answer yet` : `Sent ${ago(m.atISO)} ago, not seen yet`).replace("now ago", "just now");
/** Owner's view of an unanswered invite: Sent → Seen → Joined, remind (once an hour, the server checks too), cancel. */
const inviteState = (m, priv) => {
  const last = Math.max(Date.parse(m.atISO) || 0, Date.parse(m.remindedISO || "") || 0), wait = Math.max(0, Math.ceil((last + 3600000 - Date.now()) / 60000));
  return `<div class="pt-iv"><div class="st" role="img" aria-label="${m.seenISO ? "Seen, not joined yet" : "Sent, not seen yet"}">${[["Sent", 1], ["Seen", m.seenISO], ["Joined", 0]].map(([l, on]) => `<span class="${on ? "on" : ""}"><i></i>${l}</span>`).join("")}</div>
    <div><button class="pt-b go" data-x="remind" data-at="${esc(m.atISO)}" data-u="${esc(m.uid)}" ${wait || priv ? "disabled" : ""}>${priv ? "Project is private" : wait ? `Remind in ${wait} min` : "Remind"}</button><button class="pt-b" data-x="cancelinv" data-at="${esc(m.atISO)}" data-u="${esc(m.uid)}">Cancel invite</button></div></div>`;
};
const pct = (p) => { const t = p.tasks.filter((x) => !x.parent); return t.length ? Math.round((t.filter((x) => x.done).length / t.length) * 100) : p.status === "done" ? 100 : 0; };
const daysTo = (d) => Math.round((Date.parse(`${d}T12:00:00Z`) - Date.parse(`${today()}T12:00:00Z`)) / 864e5);
const dueText = (n) => (n < 0 ? `Overdue ${-n} day${n === -1 ? "" : "s"}` : n === 0 ? "Due today" : n === 1 ? "Due tomorrow" : `Due in ${n} days`);
const agoText = (iso) => `${ago(iso)} ago`.replace("now ago", "just now");
const cap = (t) => t[0].toUpperCase() + t.slice(1);
const live = () => D.projects.filter((p) => p.myRole !== "pending"); // an invite must be accepted first
const closed = (p) => p.status === "done" || p.status === "cancel";
const inScope = (x, s) => s === "all" || (s === "mine" ? x.myRole === "owner" : s === "shared" ? x.myRole !== "owner" : s === "star" ? !!x.star : !closed(x) && x.tasks.some((k) => !k.done && k.assigneeUid === D.me));
/** The projects of the menu and the search, before the status filter. */
const base = () => live().filter((x) => inScope(x, scope) && (!type || x.category === type) && `${x.title} ${x.description} ${x.cls ?? ""} ${x.tasks.map((k) => k.title).join(" ")}`.toLowerCase().includes(q.trim().toLowerCase()));
const found = () => base().filter((x) => stat === "all" || x.status === stat);
const types = () => [...new Set([...D.categories, ...live().map((p) => p.category)])]; // + "Mod" from before v4, while a project still has it
const clear = () => { q = ""; scope = "all"; type = ""; stat = "all"; };
/** The project shown in Details: the one you opened. When a search or filter hides it: the first match, and it comes back when you clear the search. */
const cur = () => { if (!D) return undefined; const l = found(); return l.find((p) => p.id === open) ?? l.find((p) => p.id === shown) ?? GROUPS.map((k) => l.find((p) => p.status === k)).find(Boolean); };

/** auto = a refresh nobody asked for: it waits while a drop-down or date picker is in use, because drawing would close it. */
async function load(auto) {
  const n = ++runNo;
  const r = await fetch(API, { cache: "no-store" });
  const b = await r.json().catch(() => ({}));
  if (n !== runNo) return; // a newer answer is on its way
  if (!r.ok) throw new Error(b.error || `Error ${r.status}`);
  const f = document.activeElement;
  if (auto && !want && root?.contains(f) && (f.tagName === "SELECT" || f.type === "date" || f.dataset.late)) { missed = true; return; } // D stays too: what you see is what a click changes
  D = b; missed = false;
  if (want) { const id = want; hot = id; go(id); (root?.querySelector(".pt-inv.hot") || root?.querySelector(".pt-dt"))?.scrollIntoView({ block: "start" }); return; } // opened from an alert
  draw(); // unfinished text and the keyboard stay (see draw)
}
/** late = a box that saves by itself when you leave it: it must not swallow the click that made you leave it. */
async function run(body, quiet = false, api = API, late = false) {
  if (!late) busy = true;
  try {
    const r = await fetch(api, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    const b = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(b.error || `Error ${r.status}`);
    if (b.warn) notify(String(b.msg), 1); else if (!quiet) notify("✓ " + String(b.msg || "Saved"));
    busy = false;
    await load().catch(() => {});
    return b;
  } catch (e) {
    busy = false;
    notify(e.message, 1);
    await load().catch(() => {}); // show how it really is
    return null;
  }
}

/* ───────── small parts ───────── */
const kv = (s) => `--k:${STAT[s][1]};--i:${STAT[s][2]}`;
const bar = (p) => `<span class="pt-pr" aria-hidden="true"><i style="width:${pct(p)}%;background:${STAT[p.status][3]}"></i></span>`;
const st = (s) => `<span class="pt-st" style="${kv(s)}">${STAT[s][0]}</span>`;
const lateOf = (p) => (closed(p) ? 0 : p.tasks.filter((k) => !k.done && k.due && k.due < today()).length);
const due = (p) => { const n = lateOf(p); return n ? `<span class="late">⚠ ${n} overdue</span>` : `<span class="${p.deadline && p.deadline < today() && !closed(p) && p.status !== "hold" ? "late" : "mut"}">${p.deadline ? day(p.deadline) : "No date"}</span>`; };
const lock = (p) => (p.privacy === "private" ? "🔒 " : "");
const icon = (c) => ICON[c] ?? ICON.Other;
const h3 = (d, t, x = "") => `<h3 ${x}>${svg(d)}${t}</h3>`;

/* ───────── menu, needs you, filters ───────── */
function menu() {
  return `<nav class="pt-nav" aria-label="Project Tracker menu"><img src="/images/logo.png" alt="505th Expeditionary Force"><button data-x="main">← Main menu</button>${D.road ? '<button class="t" data-x="road">ROADMAP</button>' : ""}<span class="t" aria-current="page">PROJECT TRACKER</span>
    ${Object.entries(SCOPES).map(([k, l]) => `<button class="s ${scope === k && !type ? "on" : ""}" data-f="${k}" aria-pressed="${scope === k && !type}">${l}<span class="n">${live().filter((p) => inScope(p, k)).length}</span></button>`).join("")}<h2><button data-x="types" aria-expanded="${allTypes}" title="${allTypes ? "Minimise the types" : "Show all types"}">TYPES<span class="n">${allTypes ? "− Hide" : "＋ Show"}</span></button></h2>
    ${types().filter((t) => allTypes || t === type).map((t) => { const n = live().filter((p) => p.category === t).length; return `<button class="${type === t ? "on" : ""}" data-ty="${esc(t)}" aria-pressed="${type === t}">${svg(icon(t))}${esc(t)}${n ? `<span class="n mut">${n}</span>` : ""}</button>`; }).join("")}${mineClosed().length ? `<button class="cl" data-x="clean">Clean up finished<span class="n">${mineClosed().length}</span></button>` : ""}</nav>`;
}
function needs() {
  const inv = D.projects.filter((x) => x.myRole === "pending");
  const tasks = live().filter((x) => !closed(x)).flatMap((x) => x.tasks.filter((k) => !k.done && k.due && k.assigneeUid === D.me && daysTo(k.due) <= 3).map((k) => ({ k, x, n: daysTo(k.due) }))).sort((a, b) => a.n - b.n);
  if (!inv.length && !tasks.length) return "";
  const l = allTasks ? tasks : tasks.slice(0, 4);
  return `<section class="pt-ny" aria-label="Needs you"><h2>NEEDS YOU</h2>${inv.map((x) => { const m = x.members.find((y) => y.uid === D.me) || {};
    return `<div class="pt-inv ${x.id === hot ? "hot" : ""}" role="alert"><div><b>${esc(name(m.invitedBy))} invited you to ${esc(x.title)}.</b> As ${m.role === "viewer" ? "viewer: you can read and comment." : "editor: you can add and finish tasks."}${m.message ? ` “${esc(m.message)}”` : ""}${m.atISO ? " " + agoText(m.atISO) : ""}</div>
      <button class="pt-b yes" data-x="accept" data-id="${esc(x.id)}" data-at="${esc(m.atISO || "")}">Accept and open</button><button class="pt-b" data-x="decline" data-id="${esc(x.id)}" data-at="${esc(m.atISO || "")}">Decline</button></div>`; }).join("")}
    ${tasks.length ? `<div class="pt-nt">${l.map(({ k, x, n }) => `<button data-open="${esc(x.id)}" data-t="${esc(k.id)}" title="${esc(x.title)}"><span class="${n < 0 ? "late" : "gd"}">${dueText(n)}</span> · ${esc(k.title)}</button>`).join("")}${tasks.length > l.length ? `<button class="gd" data-x="moretasks">+ ${tasks.length - l.length} more</button>` : ""}</div>` : ""}</section>`;
}
function filters() {
  const b = base();
  return `<div class="pt-bar"><button class="pt-chip ${stat === "all" ? "on" : ""}" style="--k:var(--c);--i:var(--c)" data-st="all" aria-pressed="${stat === "all"}">All&nbsp; ${b.length}</button>${GROUPS.map((k) => `<button class="pt-chip ${stat === k ? "on" : ""}" style="${kv(k)}" data-st="${k}" aria-pressed="${stat === k}">${STAT[k][0]}&nbsp; ${b.filter((p) => p.status === k).length}</button>`).join("")}
    <select class="pt-sel" data-x="scope" aria-label="Which projects">${Object.entries(SCOPES).map(([k, l]) => `<option value="${k}" ${scope === k ? "selected" : ""}>${l}</option>`).join("")}</select><select class="pt-sel" data-x="type" aria-label="Project type"><option value="">All types</option>${types().map((t) => `<option ${type === t ? "selected" : ""}>${esc(t)}</option>`).join("")}</select>
    <input type="search" id="pjQ" value="${esc(q)}" placeholder="Find a project or task" aria-label="Find a project or task">${(stat === "done" || stat === "cancel") && mineClosed().length ? '<button class="pt-b" data-x="clean">Clean up</button>' : ""}<div class="pt-views" role="group" aria-label="View">${["list", "details", "board"].map((v) => `<button class="${view === v ? "on" : ""}" data-v="${v}" aria-pressed="${view === v}">${cap(v)}</button>`).join("")}</div></div>`;
}

/* ───────── list, board ───────── */
const sorted = (l) => GROUPS.flatMap((k) => l.filter((p) => p.status === k));
const tableHtml = (l) => `<div class="pt-g pt-tw"><table class="pt-tb"><thead><tr><th scope="col">Project</th><th scope="col">Type</th><th scope="col">Status</th><th scope="col" style="width:22%">Progress</th><th scope="col">Due</th></tr></thead><tbody>${sorted(l).map((p) => `<tr><th scope="row"><button class="pt-lk pt-ov" data-open="${esc(p.id)}">${lock(p)}${esc(p.title)}</button></th><td>${esc(p.category)}</td><td>${st(p.status)}</td><td><span class="r">${bar(p)}${pct(p)}%</span></td><td>${due(p)}</td></tr>`).join("")}</tbody></table></div>`;
const boardHtml = (l) => `<div class="pt-bd">${GROUPS.filter((k) => stat === "all" || stat === k).map((k) => { const it = l.filter((p) => p.status === k); return `<section aria-label="${STAT[k][0]}" style="${kv(k)}"><h2>${STAT[k][0]}&nbsp; ${it.length}</h2>${it.map((p) => `<button class="pt-cd" data-open="${esc(p.id)}">${p.cover ? `<img src="${esc(p.cover)}" alt="" loading="lazy">` : ""}<span><b>${lock(p)}${esc(p.title)}</b>${bar(p)}<span class="r"><span>${pct(p)}%</span>${due(p)}</span></span></button>`).join("") || '<p class="mut">None</p>'}</section>`; }).join("")}</div>`;
const sideHtml = (l, c) => `<nav class="pt-g pt-ls" aria-label="Projects">${sorted(l).map((p) => `<div class="pt-li"><button class="o ${p.id === c.id ? "on" : ""}" data-open="${esc(p.id)}" ${p.id === c.id ? 'aria-current="true"' : ""}>${svg(icon(p.category), 30)}<span class="in"><span class="nm pt-ov">${lock(p)}${esc(p.title)}</span><span class="r">${bar(p)}<span class="pc">${pct(p)}%</span>${st(p.status)}</span>${lateOf(p) ? `<small>${due(p)}</small>` : ""}</span></button><button class="pt-star ${p.star ? "on" : ""}" data-x="star" data-id="${esc(p.id)}" aria-pressed="${!!p.star}" aria-label="${p.star ? "Remove star from" : "Star"} ${esc(p.title)}">${p.star ? "★" : "☆"}</button></div>`).join("")}</nav>`;

/* ───────── one project ───────── */
const opt = (l, v) => l.map(([k, t]) => `<option value="${esc(k)}" ${k === v ? "selected" : ""}>${esc(t)}</option>`).join("");
const PRIS = [["high", "▲ High"], ["med", "■ Medium"], ["low", "▼ Low"]];
function taskHtml(x, k, o, sub) {
  const kids = x.tasks.filter((c) => c.parent === k.id), nd = kids.filter((c) => c.done).length, late = !k.done && !closed(x) && k.due && k.due < today(), vis = kids.filter(o.show), adding = add === k.id && o.edit, on = ed === k.id && o.edit;
  const same = x.tasks.filter((c) => c.parent === k.parent), v = on && E?.id === k.id ? { ...k, ...E.patch } : k;
  const info = [k.priority === "high" && !k.done ? "▲ High" : "", k.assigneeUid ? name(k.assigneeUid) : sub ? "" : "Nobody yet", k.due ? (late ? `⚠ ${dueText(daysTo(k.due))}` : `due ${day(k.due)}`) : "", kids.length ? `${nd} of ${kids.length} sub-tasks` : ""].filter(Boolean).join(" · ");
  return `<div class="${sub ? "pt-kid" : "pt-tk"} ${on || adding ? "use" : ""} ${late ? "od" : ""}"><div class="pt-tr"><button class="pt-ck ${k.done ? "y" : ""}" role="checkbox" aria-checked="${k.done}" data-x="tick" data-t="${esc(k.id)}" ${o.edit ? "" : "disabled"}><i aria-hidden="true">${k.done ? "✓" : ""}</i><span><span class="x">${esc(k.title)}</span>${info ? `<small class="${late ? "late" : ""}">${esc(info)}</small>` : ""}</span></button>
    ${sub ? "" : `<span class="pt-st" style="${k.done ? kv("active") : nd ? kv("planning") : "--k:#7d8a99;--i:#b9c4d0"}">${k.done ? "Done" : nd ? "In progress" : "To do"}</span>${o.edit ? `<button class="pt-b go" data-x="sub" data-t="${esc(k.id)}" aria-label="Add a sub-task to ${esc(k.title)}">＋ Sub-task</button>` : ""}`}${o.edit ? `<button class="pt-b sq" data-x="more" data-t="${esc(k.id)}" aria-expanded="${on}" aria-label="Change ${esc(k.title)}">⋯</button>` : ""}</div>
    ${on ? `<form class="pt-ed" data-form="edit" data-t="${esc(k.id)}"><label class="w">Name<input data-e="title" maxlength="200" value="${esc(v.title)}"></label><label>Who does it<select data-e="assigneeUid"><option value="">Nobody yet</option>${opt([...new Set([...o.team, ...(k.assigneeUid ? [k.assigneeUid] : [])])].map((u) => [u, name(u)]), v.assigneeUid)}</select></label><label>Priority<select data-e="priority">${opt(PRIS, v.priority)}</select></label><label>Due date<input type="date" data-e="due" value="${esc(v.due)}"></label>
      <button class="pt-b full" data-x="saveedit" ${E?.id === k.id && Object.keys(E.patch).length ? "" : "disabled"}>Save</button><button type="button" class="pt-b" data-x="up" data-t="${esc(k.id)}" aria-label="Move ${esc(k.title)} up" ${same[0] === k ? "disabled" : ""}>↑ Up</button><button type="button" class="pt-b" data-x="down" data-t="${esc(k.id)}" aria-label="Move ${esc(k.title)} down" ${same.at(-1) === k ? "disabled" : ""}>↓ Down</button><button type="button" class="pt-b red" data-x="deltask" data-t="${esc(k.id)}" aria-label="Delete ${esc(k.title)}">Delete</button></form>` : ""}
    ${vis.length || adding ? `<div class="pt-kids">${vis.map((c) => taskHtml(x, c, o, true)).join("")}${adding ? `<form class="pt-add" data-form="sub"><input data-d="sub" maxlength="200" placeholder="Write a sub-task" aria-label="New sub-task for ${esc(k.title)}" value="${esc(draft(x.id).sub)}"><button class="pt-b full">Add</button><button type="button" class="pt-b" data-x="nosub">Close</button></form>` : ""}</div>` : ""}</div>`;
}
function tabHtml(x, o) {
  const dr = draft(x.id), links = x.links ?? [], owner = x.myRole === "owner";
  if (tab === "tasks") {
    const top = x.tasks.filter((k) => !k.parent), vis = top.filter((k) => o.show(k) || x.tasks.some((c) => c.parent === k.id && o.show(c)));
    return `<div class="pt-tab"><div class="pt-row"><b>${top.filter((k) => k.done).length} of ${top.length} tasks done</b>${bar(x)}<b>${pct(x)}%</b><select data-x="tf" aria-label="Show tasks">${opt([["all", "All tasks"], ["mine", "Mine"], ["open", "Open"], ["done", "Done"]], tf)}</select></div>
      ${vis.map((k) => taskHtml(x, k, o)).join("") || `<p class="pt-no">${top.length ? "No task here. Choose All tasks." : "No tasks yet"}</p>`}${o.edit ? `<form class="pt-add" data-form="task"><input data-d="title" maxlength="200" placeholder="Add a task" aria-label="New task" value="${esc(dr.title)}"><button class="pt-b go">＋ Add task</button></form>` : ""}</div>`;
  }
  if (tab === "pics") return `<div class="pt-tab"><div class="pt-gal" data-drop="${o.edit ? 1 : 0}">${x.images.map((im) => `<figure><a href="${esc(im.url)}" target="_blank" rel="noopener"><img src="${esc(im.url)}" alt="${esc(im.name || "Project picture")}" loading="lazy"></a>${o.edit ? `<figcaption>${owner && x.cover !== im.url ? `<button class="pt-lk" data-x="setcover" data-u="${esc(im.url)}">Make cover</button>` : `<span>${x.cover === im.url ? "Cover" : ""}</span>`}<button class="pt-lk late" data-x="delimg" data-u="${esc(im.url)}">Remove</button></figcaption>` : ""}</figure>`).join("")}
      ${o.edit ? '<label class="pt-up">＋ Upload or drop<input type="file" class="pt-sr" accept="image/*" multiple data-up="images"></label>' : ""}</div>${o.edit || x.images.length ? "" : '<p class="pt-no">No pictures yet</p>'}</div>`;
  if (tab === "talk") return `<div class="pt-tab">${x.comments.map((c) => `<div class="pt-cm">${av(c.uid, 30)}<div><div class="h"><b>${esc(name(c.uid))}</b><small>${agoText(c.atISO)}</small>${owner || c.uid === D.me ? `<button class="pt-lk late" data-x="delcm" data-c="${esc(c.id)}">Delete</button>` : ""}</div><div class="tx">${esc(c.text)}</div></div></div>`).join("")}
      <textarea data-d="cm" rows="3" maxlength="2000" placeholder="Write a comment. Only the team sees it." aria-label="Comment">${esc(dr.cm)}</textarea><div class="pt-row"><select data-x="tag" aria-label="Tag someone, they get an alert"><option value="">@ Tag someone</option>${opt(o.team.filter((u) => u !== D.me).map((u) => [u, name(u)]))}</select><button class="pt-b full" data-x="post">Post</button></div></div>`;
  if (tab === "links") return `<div class="pt-tab">${links.map((l) => `<div class="pt-ln"><a href="${esc(l.url)}" target="_blank" rel="noopener">${esc(l.name || l.url)}${l.name ? `<small>${esc(l.url)}</small>` : ""}</a>${o.edit ? `<button class="pt-b sq" data-x="dellink" data-id="${esc(l.id)}" aria-label="Remove ${esc(l.name || l.url)}">✕</button>` : ""}</div>`).join("") || '<p class="pt-no">No links yet. Add GitHub, Google Docs or YouTube links here.</p>'}
      ${o.edit ? `<form class="pt-add" data-form="link"><input data-d="url" maxlength="500" placeholder="Paste a link" aria-label="Link" value="${esc(dr.url)}"><input data-d="urlName" maxlength="80" placeholder="Name (optional)" aria-label="Name of the link" value="${esc(dr.urlName)}"><button class="pt-b go">Add link</button></form>` : ""}</div>`;
  return `<div class="pt-tab" style="gap:0"><span class="mut">Started ${day(x.createdAtISO.slice(0, 10))}</span>${[...x.activity].reverse().map((a) => `<div class="pt-lg"><i aria-hidden="true">${esc(a.icon)}</i><span>${esc(a.text)}</span><small>${ago(a.atISO)}</small></div>`).join("")}</div>`;
}
/** The project's point on the roadmap. Switch on = a new linked point (Staff only). Switch off = that point is deleted. */
function roadHtml(x, edit) {
  const r = x.road, may = r ? r.canDelete !== false && r.version : x.privacy !== "private";
  return `<section class="pt-rd" aria-label="Roadmap"><div class="pt-row">${h3(UI.map, "Roadmap")}${edit ? `<button class="pt-sw" role="switch" aria-checked="${!!r}" aria-label="Show this project on the roadmap" data-x="flip" ${may ? "" : "disabled"}><i></i></button>` : ""}</div>
    ${r ? `<div class="bx"><div><b>${esc(r.title)}</b><span>${STAGE[r.stage] || ""}</span></div>${bar(x)}<div><span>${pct(x)}% done${r.when ? `, ${esc(r.when)}` : ""}</span></div></div><span>List: ${esc(ROAD[r.list] || r.list)}. ${x.privacy === "private" ? "This project is private, so the roadmap shows no progress." : "Progress updates by itself. Tasks, notes and people stay private."}</span>${edit && !may ? "<span>Only the person who added it, Commander or Developer can take it off.</span>" : ""}<button class="pt-lk" data-x="road" data-id="${esc(r.id)}">Open this point on the roadmap →</button>`
      : `<span>${x.privacy === "private" ? "A private project can't be on the roadmap. Change “Who sees it” first." : edit ? "Not on the roadmap. Switch it on to add this project. It starts on Staff only." : "Not on the roadmap."}</span>`}</section>`;
}
function detail(x) {
  const role = x.myRole, owner = role === "owner", edit = owner || role === "editor", dr = draft(x.id), notes = x.notes ?? "", n = x.deadline && !closed(x) ? daysTo(x.deadline) : null;
  const team = [x.ownerUid, ...x.members.filter((m) => m.status === "active").map((m) => m.uid)];
  const o = { edit, team, show: (k) => tf === "all" || (tf === "mine" ? k.assigneeUid === D.me : tf === "open" ? !k.done : k.done) };
  const f = (l, v, tag = "div") => `<${tag} class="pt-f"><span>${l}</span>${v}</${tag}>`;
  return `<article class="pt-g pt-dt" aria-label="${esc(x.title)}">${x.cover ? `<img class="pt-cv" src="${esc(x.cover)}" alt="">` : ""}<div class="pt-top"><button class="pt-b pt-back" data-x="tolist">↑ All projects</button><div class="pt-row"><h2 class="pt-ov">${esc(x.title)}</h2>${owner ? `<select data-x="set" data-k="status" aria-label="Status" style="border-color:${STAT[x.status][1]};color:${STAT[x.status][2]}">${opt(GROUPS.map((k) => [k, STAT[k][0]]), x.status)}</select>` : st(x.status)}</div>
      ${n !== null ? `<span class="${n < 0 ? "late" : "gd"}">${n < 0 ? `⚠ Deadline was ${day(x.deadline)}, ${-n} day${n === -1 ? "" : "s"} late` : `Due ${day(x.deadline)} (${n === 0 ? "today" : `${n} day${n === 1 ? "" : "s"}`})`}</span>` : ""}
      <p class="pt-desc pt-ov">${x.description ? esc(x.description) : '<span class="mut">No description yet.</span>'}</p>
      <div class="pt-row">${owner ? '<button class="pt-b" data-x="edit">Edit</button><label class="pt-b">Change cover<input type="file" class="pt-sr" accept="image/*" data-up="cover"></label><button class="pt-b red" data-x="delproj">Delete</button>' : '<button class="pt-b" data-x="leave">Leave project</button>'}</div>
      <div class="pt-tabs" role="group" aria-label="Parts of the project">${[["tasks", "Tasks"], ["pics", `Pictures ${x.images.length || ""}`], ["talk", `Discussion ${x.comments.length || ""}`], ["links", `Links ${(x.links ?? []).length || ""}`], ["log", "Activity"]].map(([k, l]) => `<button class="${tab === k ? "on" : ""}" data-tab="${k}" aria-pressed="${tab === k}">${svg(UI[k], 18)}${l}</button>`).join("")}</div></div>${tabHtml(x, o)}</article>
    <div class="pt-sd"><section class="pt-g" aria-label="Project information">${h3(UI.info, "Project information")}${f("Owner", `<span class="pt-ov">${esc(name(x.ownerUid))}</span>`)}
      ${owner ? f("Type", `<select data-x="set" data-k="category">${opt([...new Set([...(D.categories.includes(x.category) ? [] : [x.category]), ...D.categories])].map((c) => [c, c]), x.category)}</select>`, "label") + f("Priority", `<select data-x="set" data-k="priority" ${x.priority === "high" ? 'style="border-color:var(--bad)"' : ""}>${opt(PRIS, x.priority)}</select>`, "label")
        + f("Due date", `<input type="date" data-late="deadline" value="${esc(x.deadline)}">`, "label") + f("Who sees it", `<select data-x="set" data-k="privacy">${opt([["invite", "People you invite"], ["private", "Only you"]], x.privacy)}</select>`, "label") + (MODS.includes(x.category) || x.cls ? f("Class name", `<input data-late="cls" maxlength="60" placeholder="Optional" value="${esc(x.cls ?? "")}">`, "label") : "")
        : f("Type", `<span>${esc(x.category)}</span>`) + f("Priority", `<span>${PRIS.find(([k]) => k === x.priority)?.[1] ?? ""}</span>`) + f("Due date", `<span>${x.deadline ? day(x.deadline) : "No date"}</span>`) + (x.cls ? f("Class name", `<span class="pt-ov">${esc(x.cls)}</span>`) : "")}</section>
      ${D.road ? roadHtml(x, edit) : ""}
      <section class="pt-g" aria-label="Notes">${h3(UI.notes, "Notes")}${edit ? `<textarea data-d="notes" rows="4" maxlength="5000" aria-label="Project notes" placeholder="Write notes for the team">${esc(dr.notes ?? notes)}</textarea><div class="pt-row" data-dirty ${dr.notes !== null && dr.notes !== notes ? "" : "hidden"}><button class="pt-b full" data-x="savenotes">Save notes</button><button class="pt-b" data-x="undonotes">Undo</button><span class="gd">Not saved yet</span></div>` : `<p class="pt-desc pt-ov">${notes ? esc(notes) : '<span class="mut">No notes yet</span>'}</p>`}</section>
      <section class="pt-g" aria-label="People"><div class="pt-row">${h3(UI.team, "People", 'style="flex:1"')}${owner ? '<button class="pt-b go" data-x="invite">＋ Invite</button>' : ""}</div>${[{ uid: x.ownerUid, role: "owner", status: "active" }, ...x.members].map((m) => { const r = m.status === "pending" ? "pending" : m.role, mine = x.tasks.filter((k) => k.assigneeUid === m.uid);
        return `<div class="pt-pp">${av(m.uid, 34)}<div>${esc(name(m.uid))}<small>${m.status === "pending" ? (owner ? inviteText(m) : "Invited, no answer yet") : r === "viewer" ? `${joined(m)}Reads and comments` : `${joined(m)}${mine.length} task${mine.length === 1 ? "" : "s"}, ${mine.filter((k) => k.done).length} done`}</small></div>
          ${owner && m.status === "pending" ? inviteState(m, x.privacy === "private") : owner && m.uid !== x.ownerUid ? `<select data-x="role" data-u="${esc(m.uid)}" aria-label="Role for ${esc(name(m.uid))}">${opt([["editor", "Editor"], ["viewer", "Viewer"], ["owner", "Make owner"], ["remove", "Remove"]], m.role)}</select>` : `<span style="color:${ROLE[r]}">${cap(r)}</span>`}</div>`; }).join("")}</section></div>`;
}

const keyOf = (el) => [el.id, ...["x", "id", "t", "u", "c", "d", "e", "f", "k", "ty", "st", "v", "tab", "late", "open", "up"].map((k) => el.dataset[k] || ""), el.getAttribute("href") || ""].join("|");
let down = 0; // when the mouse button went down: a redraw then would swap the button under it, and the click is lost
function draw() {
  if (!root || !D) return;
  if (Date.now() - down < 700) return void setTimeout(draw, 60);
  // Keep the keyboard, the text cursor and the text of a half-changed box where they were. Other text comes from drafts.
  const f = document.activeElement, k = root.contains(f) && f !== root ? keyOf(f) : null, at = k && "selectionStart" in f ? [f.selectionStart, f.selectionEnd] : null, half = k && f.dataset.late ? f.value : null, l = found(), c = cur(), top = root.querySelector(".pt-nav")?.scrollTop ?? 0;
  if (c && shown && c.id !== shown) { ed = add = ""; E = null; tab = "tasks"; tf = "all"; }
  shown = c?.id ?? null; open ??= shown; // a refresh never swaps the project you are looking at
  root.innerHTML = `<div class="pt ${own ? "" : "nomenu"}">${menu()}<div class="pt-main" role="region" aria-label="Project Tracker"><header class="pt-head"><div><h1>PROJECT <span>TRACKER</span></h1><svg viewBox="0 0 48 24" width="48" height="24" aria-hidden="true"><path d="M0 24L14 0h10L10 24zM20 24L34 0h10L30 24z" fill="currentColor"></path></svg>${D.road ? '<button class="pt-road" data-x="road"><span>DEVELOPMENT ROADMAP →</span></button>' : ""}<span class="sp"></span>
      <button class="pt-b pt-mm" data-x="main">← Main menu</button>${own ? "" : '<button class="pt-b pt-pm" data-x="own">☰ Project menu</button>'}<button class="pt-b gold" data-x="new">＋ New project</button></div></header>
    ${needs()}${filters()}${l.length ? (view === "list" ? tableHtml(l) : view === "board" ? boardHtml(l) : `<div class="pt-cols">${sideHtml(l, c)}${detail(c)}</div>`) : `<div class="pt-g pt-no">${live().length ? 'No project here. <button class="pt-lk" data-x="clear">Show all projects</button>' : "No projects yet. Press ＋ New project."}</div>`}</div></div>`;
  root.querySelector(".pt-nav").scrollTop = top;
  if (k) { const el = [...root.querySelectorAll("button,input,select,textarea,a")].find((b) => keyOf(b) === k && b.getClientRects().length); if (el) { if (half !== null) el.value = half; el.focus({ preventScroll: true }); if (at && at[0] !== null) try { el.setSelectionRange(at[0], at[1]); } catch { /* not a text box */ } } }
}
function setView(v) { view = v; keep("pj:view4", v); }
function go(id) { want = null; open = id; if (!found().some((p) => p.id === id)) clear(); setView("details"); draw(); root.querySelector(".pt-dt")?.scrollIntoView({ block: "nearest" }); }

/* ───────── pop-ups (project form + invite) ───────── */
function modal(title, body, foot, onBind) {
  const ov = document.createElement("div");
  ov.className = "v2m pj-ov"; // .v2m = the Terminal's modal overlay (fonts, buttons, fields)
  ov.innerHTML = `<div class="pj-md" role="dialog" aria-modal="true" aria-label="${esc(title)}"><div class="pj-mh"><img src="https://i.ibb.co/d0Gn5M5R/505-TH-Logo.png" alt="">505TH COMMAND NETWORK<button data-m="close" aria-label="Close">✕</button></div>
    <div class="pj-mt">${esc(title)}</div><div class="pj-mb">${body}</div><div class="pj-mf">${foot}</div></div>`;
  document.body.appendChild(ov);
  const before = document.activeElement, was = before && root.contains(before) ? keyOf(before) : null;
  const close = () => { ov.remove(); document.removeEventListener("keydown", key, true); (before?.isConnected ? before : was && [...root.querySelectorAll("button")].find((b) => keyOf(b) === was))?.focus?.(); };
  const key = (e) => {
    if (document.querySelector(".cf-ov")) return; // a question is open on top
    if (e.key === "Escape") return close();
    if (e.key !== "Tab") return;
    const l = [...ov.querySelectorAll("button:not(:disabled),input,select,textarea")].filter((x) => x.offsetParent), i = l.indexOf(document.activeElement);
    if (i < 0 || (e.shiftKey ? i === 0 : i === l.length - 1)) { e.preventDefault(); l[e.shiftKey ? l.length - 1 : 0]?.focus(); } // the keyboard stays in the window
  };
  document.addEventListener("keydown", key, true);
  ov.addEventListener("mousedown", (e) => e.target === ov && close());
  ov.addEventListener("click", (e) => e.target.closest('[data-m="close"]') && close());
  onBind(ov, close);
  ov.querySelector("input:not([type=file]),textarea")?.focus();
}

function projForm(p, type) {
  const v = { title: p?.title || "", description: p?.description || "", category: p?.category || type || "Other", priority: p?.priority || "med", status: p?.status || "planning", deadline: p?.deadline || "", privacy: p?.privacy || "invite", cover: p?.cover || "" };
  const sel = (k, opts) => `<select class="fld" data-k="${k}">${opts.map(([val, l]) => `<option value="${val}" ${esc(v[k]) === val ? "selected" : ""}>${l}</option>`).join("")}</select>`;
  modal(p ? "✎ EDIT PROJECT" : "＋ NEW PROJECT", `
    <label class="lbl">COVER IMAGE</label><label class="pj-cv" style="${v.cover ? `background:url('${esc(v.cover)}') center/cover` : ""}"><span>${v.cover ? "📷 CHANGE" : "📷 ADD A COVER (OPTIONAL)"}</span><input type="file" accept="image/*" hidden data-k="coverfile"></label>
    <label class="lbl" for="pjT">NAME</label><input class="fld" id="pjT" data-k="title" maxlength="80" value="${esc(v.title)}">
    <label class="lbl" for="pjD">DESCRIPTION</label><textarea class="fld" id="pjD" data-k="description" rows="5" maxlength="5000">${esc(v.description)}</textarea>
    <div class="g2"><div><label class="lbl">TYPE</label>${sel("category", [...new Set([...(p ? [p.category] : []), ...D.categories])].map((c) => [esc(c), esc(c)]))}</div><div><label class="lbl">DEADLINE (OPTIONAL)</label><input class="fld" type="date" data-k="deadline" value="${esc(v.deadline)}"></div>
      <div><label class="lbl">STATUS</label>${sel("status", Object.entries(STAT).map(([k, [l]]) => [k, l.toUpperCase()]))}</div><div><label class="lbl">PRIORITY</label>${sel("priority", Object.entries(PRI).map(([k, [l]]) => [k, l]))}</div></div>
    <label class="lbl">WHO CAN SEE IT</label><div class="g2" role="radiogroup">${[["private", "🔒 PRIVATE", "Only you"], ["invite", "👥 INVITE ONLY", "You + people you invite"]].map(([k, l, s]) =>
      `<button type="button" class="pv-o ${v.privacy === k ? "on" : ""}" role="radio" aria-checked="${v.privacy === k}" data-pv="${k}"><b>${l}</b><small>${s}</small></button>`).join("")}</div>`,
    `<button class="b" data-m="close">CANCEL</button><button class="b cy" data-m="save">${p ? "SAVE" : "CREATE PROJECT"}</button>`,
    (ov, close) => {
      ov.addEventListener("input", (e) => { const k = e.target.dataset.k; if (k && k !== "coverfile") v[k] = e.target.value; });
      ov.addEventListener("change", async (e) => {
        if (e.target.dataset.k !== "coverfile" || !e.target.files[0]) return;
        const lab = ov.querySelector(".pj-cv span"); lab.textContent = "UPLOADING…";
        try { v.cover = (await uploadImage(e.target.files[0], "505th_projects")).secure_url; ov.querySelector(".pj-cv").style.background = `url('${v.cover}') center/cover`; lab.textContent = "📷 CHANGE"; }
        catch (err) { lab.textContent = "📷 ADD A COVER (OPTIONAL)"; notify("UPLOAD FAILED: " + err.message, 1); }
      });
      ov.addEventListener("click", async (e) => {
        const pv = e.target.closest("[data-pv]");
        if (pv) { v.privacy = pv.dataset.pv; ov.querySelectorAll("[data-pv]").forEach((b) => { b.classList.toggle("on", b === pv); b.setAttribute("aria-checked", b === pv); }); }
        if (e.target.closest('[data-m="save"]')) {
          if (!v.title.trim()) return notify("GIVE THE PROJECT A NAME", 1);
          const r = await run(p ? { action: "update", id: p.id, ...v } : { action: "create", ...v });
          if (r) { close(); if (r.id) go(r.id); }
        }
      });
    });
}

const kb = (n) => (n < 1024 ? `${n} B` : `${(n / 1024).toFixed(1)} KB`);
/** Clean up: delete your own finished and cancelled projects, and see what that does for the database. */
function cleanUp() {
  const l = mineClosed().sort((a, b) => (a.deadline || "9").localeCompare(b.deadline || "9") || a.title.localeCompare(b.title)), tick = new Set();
  let info = null, road = true;
  modal("CLEAN UP FINISHED PROJECTS", `<div class="pt-cu"><p data-c="top">Reading the sizes…</p>
    <label class="al"><input type="checkbox" data-c="all"><b>Select all</b><small data-c="sum">Nothing selected</small></label>
    <div class="ls">${l.map((x) => `<label><input type="checkbox" data-one="${esc(x.id)}"><span class="pt-ov">${esc(x.title)}<small>${STAT[x.status][0]} · ${esc(x.category)}${x.deadline ? ` · ${day(x.deadline)}` : ""}${x.road ? " · On the Roadmap" : ""}</small></span><small data-kb="${esc(x.id)}"></small></label>`).join("")}</div>
    <label class="al" ${D.road ? "" : "hidden"}><input type="checkbox" data-c="road" checked><span><b>Keep them on the Roadmap</b><small data-c="rt"></small></span></label></div>`,
    '<button class="b" data-m="close">CANCEL</button><button class="b red" data-m="del" disabled>DELETE</button>',
    (ov, close) => {
      const $ = (k) => ov.querySelector(`[data-c="${k}"]`), go = ov.querySelector('[data-m="del"]'), sum = (a) => a.reduce((s, x) => s + (info?.sizes?.[x.id] ?? 0), 0), picked = () => l.filter((x) => tick.has(x.id));
      const show = () => {
        const n = tick.size, st = info?.storage;
        if (info?.error) $("top").innerHTML = `<span class="late" role="alert">⚠ ${esc(info.error)}. You can't delete now. Close this window and try again.</span>`;
        else if (info) $("top").innerHTML = `${st ? `Database: <b>${st.usedMb.toFixed(1)} MB of ${st.capMb} MB</b> used (${((st.usedMb / st.capMb) * 100).toFixed(1)} %). ` : ""}These ${l.length} projects use <b>${kb(sum(l))}</b>.`;
        ov.querySelectorAll("[data-kb]").forEach((e) => { const b = info?.sizes?.[e.dataset.kb]; e.textContent = b ? kb(b) : ""; });
        ov.querySelectorAll("[data-one]").forEach((e) => { e.checked = tick.has(e.dataset.one); });
        $("all").checked = n === l.length; $("all").indeterminate = n > 0 && n < l.length;
        $("sum").textContent = n ? `${n} selected${info?.sizes ? `, ${kb(sum(picked()))}` : ""}` : "Nothing selected";
        $("rt").textContent = road ? "The pictures stay the same. Cancelled ones stay hidden." : "Their Roadmap points are deleted too, and the pictures change.";
        go.disabled = !n || !info?.sizes; go.textContent = n ? `DELETE ${n} PROJECT${n === 1 ? "" : "S"}` : "DELETE";
      };
      show();
      fetch(API, { method: "POST", headers: { "content-type": "application/json" }, body: '{"action":"closed"}' }).then(async (r) => { const b = await r.json().catch(() => ({})); info = r.ok ? b : { error: b.error || `Error ${r.status}` }; }).catch(() => { info = { error: "No answer from the website" }; }).then(show);
      ov.addEventListener("change", (e) => {
        const d = e.target.dataset;
        if (d.one) { if (!tick.delete(d.one)) tick.add(d.one); }
        else if (d.c === "all") { const every = tick.size === l.length; tick.clear(); if (!every) l.forEach((x) => tick.add(x.id)); }
        else if (d.c === "road") road = e.target.checked;
        show();
      });
      go.addEventListener("click", async () => {
        const a = picked(), n = a.length, r = a.filter((x) => x.road).length;
        if (busy || !(await ask({ kind: "danger", title: `DELETE ${n} PROJECT${n === 1 ? "" : "S"}?`, item: n === 1 ? a[0].title : "", body: `All tasks, images, notes and comments are removed. This can't be undone.${r ? (road ? ` The Roadmap keeps ${r} of them.` : ` ${r} Roadmap point${r === 1 ? " is" : "s are"} deleted too.`) : ""}`, go: `DELETE ${n}` }))) return;
        go.disabled = true;
        const done = await run({ action: "closed.delete", ids: a.map((x) => x.id), keep: road }); if (done) { (done.ids || []).forEach((id) => drafts.delete(id)); open = null; close(); draw(); } else show();
      });
    });
}

function inviteBox(p) {
  const inTeam = new Set([p.ownerUid, ...p.members.map((m) => m.uid)]);
  let sel = [];
  modal(`👥 INVITE TO ${p.title.toUpperCase()}`, `<p class="dim" style="font-size:13px;margin:0 0 8px">Choose staff to invite. They can accept or decline in the Hub or Terminal. Only staff with Projects access are listed.</p>
    <input class="fld" id="pjFind" placeholder="🔍 Find a member…" aria-label="Find a member" style="width:100%"><div class="pj-dd"></div><div class="pj-sel"></div>
    <textarea class="fld" id="pjMsg" rows="2" maxlength="300" placeholder="Optional message…" aria-label="Message" style="width:100%;margin-top:10px;resize:none"></textarea>`,
    `<button class="b" data-m="close">CANCEL</button><button class="b cy" data-m="send" disabled>SEND INVITES</button>`,
    (ov, close) => {
      const dd = ov.querySelector(".pj-dd"), box = ov.querySelector(".pj-sel"), send = ov.querySelector('[data-m="send"]');
      const redraw = () => {
        box.innerHTML = sel.length ? `<div class="lbl">TO INVITE</div>${sel.map((s) => `<div class="pj-row">${av(s.uid, 22)}${esc(name(s.uid))}<select class="fld" data-role="${s.uid}" aria-label="Role" style="margin-left:auto"><option value="editor" ${s.role === "editor" ? "selected" : ""}>EDITOR — add &amp; tick tasks</option><option value="viewer" ${s.role === "viewer" ? "selected" : ""}>VIEWER — read + comment</option></select><button class="lk" data-rm="${s.uid}" aria-label="Remove">✕</button></div>`).join("")}` : "";
        send.disabled = !sel.length; send.textContent = `SEND ${sel.length || ""} INVITE${sel.length === 1 ? "" : "S"}`;
      };
      ov.querySelector("#pjFind").addEventListener("input", (e) => {
        const s = e.target.value.trim().toLowerCase();
        dd.innerHTML = s ? D.people.filter((u) => u.name.toLowerCase().includes(s)).slice(0, 8).map((u) => { const dis = inTeam.has(u.uid) || sel.some((x) => x.uid === u.uid);
          return `<button class="pj-row" data-add="${u.uid}" ${dis ? "disabled" : ""}>${av(u.uid, 22)}${esc(u.name)}<small>${inTeam.has(u.uid) ? "ALREADY IN TEAM" : esc((u.platoon || "").toUpperCase())}</small></button>`; }).join("") : "";
      });
      ov.addEventListener("change", (e) => { const u = e.target.dataset.role; if (u) sel = sel.map((x) => (x.uid === u ? { ...x, role: e.target.value } : x)); });
      ov.addEventListener("click", async (e) => {
        const a = e.target.closest("[data-add]"), rm = e.target.closest("[data-rm]");
        if (a && !a.disabled) { sel.push({ uid: a.dataset.add, role: "editor" }); dd.innerHTML = ""; ov.querySelector("#pjFind").value = ""; redraw(); }
        if (rm) { sel = sel.filter((x) => x.uid !== rm.dataset.rm); redraw(); }
        if (e.target.closest('[data-m="send"]') && sel.length) { const r = await run({ action: "invite", id: p.id, invites: sel, message: ov.querySelector("#pjMsg").value }); if (r) close(); }
      });
    });
}

/* ───────── images ───────── */
async function addImages(files, p) {
  const urls = [];
  for (const f of [...files].slice(0, 10)) {
    if (!f.type.startsWith("image/") || f.size > 10e6) { notify(`${f.name}: IMAGES UP TO 10 MB ONLY`, 1); continue; }
    try { notify("⇪ UPLOADING " + f.name.toUpperCase()); urls.push((await uploadImage(f, "505th_projects")).secure_url); } catch (e) { notify("UPLOAD FAILED: " + e.message, 1); }
  }
  if (urls.length) await run({ action: "image.add", id: p.id, urls });
}

/* ───────── events ───────── */
/** Save the open ⋯ box of a task. One save, so one alert. */
async function saveEdit(p) {
  const e = E;
  if (!e || !Object.keys(e.patch).length) return;
  if ("title" in e.patch && !e.patch.title.trim()) return notify("GIVE THE TASK A NAME", 1);
  const r = await run({ action: "task.update", id: p.id, taskId: e.id, patch: e.patch }, true);
  if (r) { ed = ""; E = null; draw(); }
}
/** Swap a task with the one above (-1) or below (1) it. */
function move(p, k, by) {
  const same = p.tasks.filter((c) => c.parent === k.parent), other = same[same.indexOf(k) + by];
  if (other) run({ action: "task.reorder", id: p.id, order: p.tasks.map((c) => (c.id === k.id ? other.id : c.id === other.id ? k.id : c.id)) }, true);
}
function bind() {
  root.addEventListener("pointerdown", () => { down = Date.now(); });
  for (const t of ["pointerup", "pointercancel"]) window.addEventListener(t, () => { down = 0; });
  root.addEventListener("click", async (e) => {
    const el = e.target.closest("[data-x],[data-open],[data-f],[data-ty],[data-st],[data-v],[data-tab]");
    if (!el || el.tagName === "SELECT") return;
    const s = el.dataset;
    if (s.open) return go(s.open);
    if (s.v) { setView(s.v); return draw(); }
    if (s.f) { scope = s.f; type = ""; return draw(); }
    if (s.ty) { type = type === s.ty ? "" : s.ty; scope = "all"; stat = "all"; return draw(); }
    if (s.st) { stat = s.st; return draw(); }
    if (s.tab) { tab = s.tab; return draw(); }
    const x = s.x, p = cur(), k = p?.tasks.find((t) => t.id === s.t);
    if (x === "main" || x === "own") { own = x === "own"; keep("pj:menu", own ? "own" : "main"); return draw(); }
    if (x === "tolist") { root.querySelector(".pt-ls").scrollIntoView(); return void root.querySelector(".pt-ls .o.on").focus({ preventScroll: true }); }
    if (x === "types") { allTypes = !allTypes; keep("pj:types", allTypes ? "open" : ""); return draw(); }
    if (x === "clean") return cleanUp();
    if (x === "clear") { clear(); return draw(); }
    if (x === "new") return projForm(null, D.categories.includes(type) ? type : "");
    if (x === "moretasks") { allTasks = true; return draw(); }
    if (x === "road") { window.showPanel?.("panel-roadmap"); if (s.id) window.dispatchEvent(new CustomEvent("ws:open", { detail: { kind: "point", id: s.id } })); return; }
    if (x === "sub") { add = add === s.t ? "" : s.t; draft(p.id).sub = ""; draw(); return void root.querySelector('[data-d="sub"]')?.focus(); }
    if (x === "nosub") { add = ""; return draw(); }
    if (x === "more") { ed = ed === s.t ? "" : s.t; E = ed ? { id: ed, patch: {} } : null; return draw(); }
    if (x === "undonotes") { draft(p.id).notes = null; return draw(); }
    if (busy) return;
    if (x === "accept" || x === "decline") {
      const r = await run({ action: "respond", id: s.id, accept: x === "accept", ...(s.at ? { inviteAt: s.at } : {}) });
      window.dispatchEvent(new CustomEvent("ws:counts"));
      if (r && x === "accept") go(s.id);
      return;
    }
    if (x === "star") return run({ action: "star", id: s.id, on: el.getAttribute("aria-pressed") !== "true" }, true);
    if (!p) return;
    if (x === "edit") return projForm(p);
    if (x === "invite") return inviteBox(p);
    if (x === "tick") return run({ action: "task.update", id: p.id, taskId: k.id, patch: { done: !k.done } }, true);
    if (x === "up" || x === "down") return move(p, k, x === "up" ? -1 : 1);
    if (x === "deltask") { const kids = p.tasks.filter((c) => c.parent === k.id).length;
      if (await ask({ kind: "danger", title: "DELETE TASK?", item: k.title, body: kids ? `Its ${kids} sub-task(s) are deleted too.` : "", go: "🗑 DELETE" })) run({ action: "task.delete", id: p.id, taskId: k.id }, true); return; }
    if (x === "delimg") { if (await ask({ kind: "danger", title: "REMOVE IMAGE?", body: "It is removed from this project.", go: "🗑 REMOVE" })) run({ action: "image.remove", id: p.id, url: s.u }, true); return; }
    if (x === "dellink") { const l = p.links.find((y) => y.id === s.id); if (await ask({ kind: "danger", title: "REMOVE LINK?", item: l.name || l.url, go: "🗑 REMOVE" })) run({ action: "link.remove", id: p.id, linkId: s.id }, true); return; }
    if (x === "setcover") return run({ action: "update", id: p.id, cover: s.u });
    if (x === "delcm") return run({ action: "comment.delete", id: p.id, commentId: s.c }, true);
    if (x === "post") { const dr = draft(p.id), sent = dr.cm; if (!sent.trim()) return;
      const r = await run({ action: "comment", id: p.id, text: sent, mentions: dr.tags.filter((u) => sent.includes("@" + name(u))) }, true); if (r && dr.cm === sent) { dr.cm = ""; dr.tags = []; draw(); } return; }
    if (x === "savenotes") { const dr = draft(p.id), sent = dr.notes; if (sent === null) return;
      const r = await run({ action: "notes", id: p.id, notes: sent, was: dr.was }, true); if (r) { if (dr.notes === sent) dr.notes = null; else dr.was = sent; draw(); } return; }
    if (x === "flip") {
      const r = p.road, api = "/api/terminal/roadmap";
      if (!r) return run({ action: "create", mustLink: true, title: p.title, from: { title: p.title, stage: TO_STAGE[p.status], when: p.deadline ? new Date(`${p.deadline}T12:00:00`).toLocaleDateString("en-GB", { month: "short", year: "numeric" }) : "", list: "staff", bullets: [], images: [], proj: p.id } }, false, api);
      if (await ask({ kind: "danger", title: "DELETE FROM THE ROADMAP?", item: r.title, body: "The point and its pictures go from the roadmap. This project stays. Posts already in Discord stay.", go: "🗑 DELETE" })) run({ action: "delete", id: r.id, version: r.version }, false, api);
      return;
    }
    if (x === "remind") return run({ action: "invite.remind", id: p.id, uid: s.u, inviteAt: s.at });
    if (x === "cancelinv") {
      const u = s.u, inviteAt = s.at;
      if (await ask({ kind: "warn", title: "CANCEL THE INVITE?", item: name(u), body: `They can no longer join ${p.title} with this invite.`, go: "CANCEL INVITE" })) run({ action: "invite.cancel", id: p.id, uid: u, inviteAt });
      return;
    }
    if (x === "delproj") { if (await ask({ kind: "danger", title: "DELETE PROJECT?", item: p.title, body: "All tasks, images, notes and comments are removed. This can't be undone.", go: "DELETE PROJECT" })) { const r = await run({ action: "delete", id: p.id }); if (r) { drafts.delete(p.id); open = null; draw(); } } return; }
    if (x === "leave") { if (await ask({ kind: "warn", title: "LEAVE PROJECT?", item: p.title, body: "Your tasks become unassigned.", go: "➖ LEAVE" })) { const r = await run({ action: "leave", id: p.id }); if (r) { open = null; draw(); } } return; }
  });
  root.addEventListener("change", async (e) => {
    const p = cur(), el = e.target, x = el.dataset.x, v = el.value;
    if (x === "scope") { scope = v; type = ""; return draw(); }
    if (x === "type") { type = v; scope = "all"; return draw(); }
    if (x === "tf") { tf = v; return draw(); }
    if (!p) return;
    if (el.dataset.up && el.files?.length) {
      if (el.dataset.up === "cover") { try { notify("⇪ UPLOADING COVER"); const u = (await uploadImage(el.files[0], "505th_projects")).secure_url; run({ action: "update", id: p.id, cover: u }); } catch (err) { notify("UPLOAD FAILED: " + err.message, 1); } }
      else addImages(el.files, p);
      el.value = ""; return;
    }
    if (x === "set") {
      if (el.dataset.k === "privacy" && v === "private" && p.members.length && !(await ask({ kind: "warn", title: "MAKE IT PRIVATE?", body: "The team keep their place, but they can't see the project while it is private.", go: "MAKE PRIVATE" }))) return draw();
      return run({ action: "update", id: p.id, [el.dataset.k]: v }, true);
    }
    if (x === "tag" && v) { const dr = draft(p.id); dr.tags = [...new Set([...dr.tags, v])]; dr.cm += `${dr.cm && !dr.cm.endsWith(" ") ? " " : ""}@${name(v)} `; draw(); const c = root.querySelector('[data-d="cm"]'); c.focus(); c.setSelectionRange(dr.cm.length, dr.cm.length); return; }
    if (x === "role") {
      const u = el.dataset.u;
      if (v === "remove") { if (await ask({ kind: "danger", title: `REMOVE ${name(u).toUpperCase()}?`, body: `They lose access to ${p.title}. Their tasks become unassigned.`, go: "✕ REMOVE" })) run({ action: "member", id: p.id, uid: u, remove: true }); else draw(); }
      else if (v === "owner") { if (await ask({ kind: "warn", title: "HAND OVER OWNERSHIP?", body: `${name(u)} becomes the owner of ${p.title}. You become an editor.`, go: "★ HAND OVER" })) run({ action: "transfer", id: p.id, uid: u }); else draw(); }
      else run({ action: "member", id: p.id, uid: u, role: v });
    }
  });
  root.addEventListener("input", (e) => {
    const el = e.target, p = cur();
    if (el.id === "pjQ") { q = el.value; return draw(); }
    if (!p) return;
    if (el.dataset.e && E) { // the ⋯ box of a task
      const k = p.tasks.find((t) => t.id === E.id); if (!k) return;
      if (el.value === k[el.dataset.e]) delete E.patch[el.dataset.e]; else E.patch[el.dataset.e] = el.value;
      root.querySelector('[data-x="saveedit"]').disabled = !Object.keys(E.patch).length;
    }
    if (!el.dataset.d) return;
    const dr = draft(p.id);
    if (el.dataset.d === "notes") { if (dr.notes === null) dr.was = p.notes ?? ""; root.querySelector("[data-dirty]").hidden = el.value === (p.notes ?? ""); }
    dr[el.dataset.d] = el.value;
  });
  root.addEventListener("submit", async (e) => {
    const f = e.target.closest("[data-form]"), p = cur();
    if (!f) return;
    e.preventDefault();
    if (!p || busy) return;
    const dr = draft(p.id), kind = f.dataset.form;
    if (kind === "edit") return saveEdit(p);
    const key = { task: "title", sub: "sub", link: "url" }[kind], sent = dr[key];
    if (!sent.trim()) return;
    const r = await run(kind === "link" ? { action: "link.add", id: p.id, url: sent, name: dr.urlName } : { action: "task.add", id: p.id, title: sent, ...(kind === "sub" ? { parent: add } : {}) }, true);
    if (r && dr[key] === sent) { dr[key] = ""; if (kind === "link") dr.urlName = ""; draw(); }
  });
  // A date or class name saves when you leave the box or press Enter (not while you are still typing the year).
  const late = (el) => { const p = cur(), k = el.dataset?.late; if (p && k && el.value.trim() !== (p[k] ?? "")) run({ action: "update", id: p.id, [k]: el.value.trim() }, true, API, true); };
  root.addEventListener("keydown", (e) => { if (e.key === "Enter" && e.target.dataset?.late) e.target.blur(); });
  root.addEventListener("focusout", (e) => { late(e.target); if (missed) { missed = false; setTimeout(() => load(true).catch(() => {}), 150); } }); // + the refresh that waited
  root.addEventListener("dragover", (e) => { if (e.target.closest('[data-drop="1"]')) e.preventDefault(); });
  root.addEventListener("drop", (e) => { const g = e.target.closest('[data-drop="1"]'), p = cur(); if (!g || !p) return; e.preventDefault(); addImages(e.dataTransfer.files, p); });
}

/* Same rules as the Hub (pages/projects.css). */
const CSS = `
@font-face { font-family: "PT Rajdhani"; font-weight: 500; font-display: swap; src: url("/terminal-panels/fonts/rajdhani-latin-500-normal.woff2") format("woff2"); }
@font-face { font-family: "PT Rajdhani"; font-weight: 600; font-display: swap; src: url("/terminal-panels/fonts/rajdhani-latin-600-normal.woff2") format("woff2"); }
@font-face { font-family: "PT Rajdhani"; font-weight: 700; font-display: swap; src: url("/terminal-panels/fonts/rajdhani-latin-700-normal.woff2") format("woff2"); }
.pt { --c: var(--color-cyan, #00d9ff); --p: var(--color-panel, #0b0f15); --ln: rgb(var(--accent-rgb, 0 217 255) / .2); --ln2: rgb(var(--accent-rgb, 0 217 255) / .12); --soft: rgb(var(--accent-rgb, 0 217 255) / .08); --p2: var(--color-panel2, #0e131b); --in: #070a0f; --ok: var(--color-ok, #22e07a); --am: var(--color-amber, #f59e0b); --bad: var(--color-bad, #ff4d4d); --r: 0px; --hd: "PT Rajdhani", Rajdhani, "Segoe UI", sans-serif; --mut: #93a1b0;
  container-type: inline-size; display: flex; flex: 1; min-width: 0; min-height: 0; color: #d6dde6; font: 500 15px/1.35 "PT Rajdhani", Rajdhani, "Segoe UI", sans-serif; }
.round .pt { --r: 8px; }
.pt *, .pt *::before { box-sizing: border-box; }
.pt h1, .pt h2, .pt h3 { margin: 0; font-family: var(--hd); font-weight: 600; line-height: 1.2; color: #fff; } .pt b { font-weight: 600; }
.pt h3 { display: flex; align-items: center; gap: 8px; font-size: 16px; letter-spacing: 1px; color: var(--c); } .pt h3 svg { color: var(--c); }
.pt svg { flex: none; } .pt p { margin: 0; } .pt small { font-size: 14px; color: var(--mut); }
.pt button { cursor: pointer; text-align: left; } .pt button:disabled { opacity: .5; cursor: default; }
.pt :focus-visible, .pt label:focus-within:has(.pt-sr) { outline: 2px solid var(--focus-c, #f59e0b); outline-offset: 2px; }
.pt .pt-sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); opacity: 0; }
.pt input:not([type=file]), .pt select, .pt textarea { min-width: 0; min-height: 40px; padding: 6px 10px; border: 1px solid var(--ln); border-radius: var(--r); background: var(--in); font: inherit; color: #fff; color-scheme: dark; }
.pt textarea { width: 100%; resize: vertical; line-height: 1.4; } .pt ::placeholder { color: #93a1b0; opacity: 1; }

/* buttons */
.pt .pt-b { position: relative; display: inline-flex; align-items: center; justify-content: center; gap: 7px; min-height: 40px; padding: 5px 14px; border: 1px solid var(--ln); border-radius: var(--r); background: transparent; font: inherit; color: #d6dde6; cursor: pointer; }
.pt .pt-b:hover:not(:disabled) { border-color: var(--c); color: #fff; }
.pt .pt-b.go { border-color: var(--c); background: var(--soft); color: var(--c); } .pt .pt-b.full { border-color: var(--c); background: rgb(var(--accent-rgb, 0 217 255) / .2); color: #fff; }
.pt .pt-b.gold { border-color: color-mix(in srgb, var(--am) 60%, transparent); background: color-mix(in srgb, var(--am) 10%, transparent); color: var(--am); } .pt .pt-b.red { border-color: color-mix(in srgb, var(--bad) 55%, transparent); color: var(--bad); } .pt .pt-b.yes { border-color: color-mix(in srgb, var(--ok) 60%, transparent); background: color-mix(in srgb, var(--ok) 12%, transparent); color: var(--ok); }
.pt .pt-b.sq { width: 40px; padding: 0; font-size: 18px; } .pt .pt-lk { min-height: 34px; padding: 0; border: 0; background: none; font: inherit; color: var(--c); } .pt .pt-lk:hover { text-decoration: underline; }
.pt .late { color: var(--bad); } .pt .gd { color: var(--am); } .pt .mut { color: var(--mut); }

/* left menu */
.pt-nav { flex: 0 0 214px; overflow: auto; display: flex; flex-direction: column; gap: 2px; padding: 12px 10px 20px; border-right: 1px solid var(--ln); background: linear-gradient(#0a1119, #070b10); }
.pt-nav img { align-self: center; width: 116px; height: 116px; object-fit: contain; margin-bottom: 6px; }
.pt-nav button { display: flex; align-items: center; gap: 12px; width: 100%; min-height: 36px; padding: 3px 12px; border: 1px solid transparent; border-radius: var(--r); background: none; font: inherit; color: #b9c4d0; }
.pt-nav button:hover { color: #fff; background: var(--soft); } .pt-nav button.on { background: var(--soft); color: var(--c); }
.pt-nav .t { min-height: 40px; font: 600 15px/20px var(--hd); letter-spacing: 1px; color: #d6dde6; } .pt-nav span.t { display: block; padding: 9px 12px; border: 1px solid var(--ln); border-radius: var(--r); background: var(--soft); color: var(--c); }
.pt-nav .s { padding-left: 26px; } .pt-nav .n { margin-left: auto; } .pt-nav h2 { margin-top: 8px; padding: 12px 12px 4px; border-top: 1px solid var(--ln2); font-size: 14px; color: var(--c); }
.pt-nav h2 button { min-height: 32px; margin: -6px -12px -2px; width: calc(100% + 24px); font: inherit; letter-spacing: inherit; color: var(--c); } .pt-nav h2 .n { font-size: 14px; font-weight: 600; letter-spacing: 0; color: #b9c4d0; } .pt-nav .cl { margin-top: 10px; border-color: var(--ln2); }

/* top */
.pt-main { flex: 1; min-width: 0; overflow: auto; display: flex; flex-direction: column; gap: 14px; padding: 0 20px 26px; }
.pt-head { flex: none; margin: 0 -20px; padding-bottom: 2px; background: color-mix(in srgb, var(--c) 38%, #0b0f15); clip-path: polygon(0 0, 100% 0, 100% calc(100% - 16px), calc(100% - 330px) calc(100% - 16px), calc(100% - 346px) 100%, 0 100%); }
.pt-head > div { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 18px; padding: 12px 20px 24px; background: linear-gradient(90deg, #0e151c, #0a0e13 60%); clip-path: polygon(0 0, 100% 0, 100% calc(100% - 16px), calc(100% - 331px) calc(100% - 16px), calc(100% - 347px) 100%, 0 100%); }
.pt-head h1 { font-size: 24px; font-weight: 700; line-height: 1.1; letter-spacing: 4px; color: var(--c); } .pt-head svg { color: color-mix(in srgb, var(--c) 45%, #0b0f15); } .pt-head .sp { flex: 1; }
.pt .pt-road { padding: 1px; border: 0; background: color-mix(in srgb, var(--am) 60%, #0b0f15); clip-path: polygon(14px 0, 100% 0, calc(100% - 14px) 100%, 0 100%); } .pt-road span { display: block; padding: 9px 26px; background: #15110a; clip-path: polygon(13px 0, 100% 0, calc(100% - 13px) 100%, 0 100%); font: 600 14px/20px var(--hd); letter-spacing: 1px; color: var(--am); } .pt .pt-road:focus-visible span { background: #4a3a10; }
.pt-main > * { flex: none; }
.pt-ny { display: flex; flex-direction: column; gap: 6px; padding: 6px 8px 6px 14px; border: 1px solid color-mix(in srgb, var(--am) 40%, transparent); border-radius: var(--r); background: color-mix(in srgb, var(--am) 5%, var(--p)); } .pt-ny > h2 { font-size: 15px; color: var(--am); padding-top: 3px; }
.pt-inv { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 10px; border-radius: var(--r); } .pt-inv.hot { outline: 2px solid var(--am); outline-offset: 2px; } .pt-inv > div { flex: 1 1 280px; min-width: 0; overflow-wrap: anywhere; color: #c6d0da; } .pt-inv b { color: #fff; }
.pt-nt { display: flex; flex-wrap: wrap; gap: 0 24px; } .pt .pt-nt button { min-height: 32px; padding: 0; border: 0; background: none; font: inherit; color: #fff; } .pt .pt-nt button:hover { text-decoration: underline; }
.pt-bar { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; } .pt-bar input { flex: 1 1 150px; } .pt .pt-bar .pt-sel { display: none; }
.pt .pt-chip { min-height: 42px; padding: 5px 12px; border: 1px solid color-mix(in srgb, var(--k) 45%, transparent); border-radius: var(--r); background: var(--p); font: inherit; color: var(--i); } .pt .pt-chip.on { border-color: var(--k); background: color-mix(in srgb, var(--k) 14%, var(--p)); color: #fff; }
.pt-views { display: flex; } .pt .pt-views button { min-height: 42px; padding: 5px 15px; border: 1px solid var(--ln); background: var(--p); font: inherit; color: #c6d0da; } .pt .pt-views .on { border-color: var(--c); background: rgb(var(--accent-rgb, 0 217 255) / .1); color: var(--c); }
.pt-no { padding: 34px 16px; text-align: center; color: var(--mut); }
.pt-g { border: 1px solid var(--ln); border-radius: var(--r); background: var(--p); }
.pt-pr { display: block; flex: 1; height: 6px; overflow: hidden; border-radius: var(--r); background: #1a222c; } .pt-pr i { display: block; height: 100%; }
.pt-st { display: inline-block; min-width: 76px; padding: 0 6px; border: 1px solid color-mix(in srgb, var(--k) 55%, transparent); border-radius: var(--r); font-size: 14px; line-height: 22px; text-align: center; white-space: nowrap; color: var(--i); }
.pt-ov { overflow-wrap: anywhere; }

/* list + details */
.pt-cols { display: flex; flex-wrap: wrap; align-items: flex-start; gap: 14px; }
.pt-ls { flex: 1 1 280px; min-width: 0; display: flex; flex-direction: column; gap: 4px; padding: 8px; }
.pt-li { position: relative; display: flex; } .pt .pt-li > .o { flex: 1; min-width: 0; min-height: 62px; display: flex; align-items: center; gap: 12px; padding: 7px 10px; border: 1px solid var(--ln2); border-radius: var(--r); background: var(--p2); font: inherit; color: #d6dde6; } .pt .pt-li > .o:hover { border-color: var(--c); }
.pt .pt-li > .o.on { border-color: var(--c); box-shadow: inset 2px 0 0 var(--c); background: rgb(var(--accent-rgb, 0 217 255) / .08); } .pt-li .in { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 5px; } .pt-li .nm { padding-right: 24px; font-size: 16px; line-height: 1.15; color: #fff; } .pt-li .r { display: flex; align-items: center; gap: 8px; } .pt-li .pc { width: 38px; text-align: right; }
.pt .pt-star { position: absolute; right: 2px; top: 0; width: 34px; height: 34px; padding: 0; border: 0; background: none; font-size: 18px; text-align: center; color: #7d8a99; } .pt .pt-star.on { color: var(--am); }
.pt-dt { flex: 3 1 500px; min-width: 0; overflow: hidden; } .pt-cv { display: block; width: 100%; max-height: 190px; object-fit: cover; }
.pt-top { display: flex; flex-direction: column; gap: 8px; padding: 14px 16px 0; } .pt-top h2 { flex: 1 1 240px; font-size: 24px; } .pt-row { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; } .pt-desc { white-space: pre-wrap; font-weight: 500; font-size: 16px; }
.pt-tabs { display: flex; flex-wrap: wrap; gap: 2px; margin: 4px -16px 0; padding: 0 12px; border-bottom: 1px solid var(--ln); } .pt .pt-tabs button { display: flex; align-items: center; gap: 7px; min-height: 42px; padding: 5px 12px; border: 0; border-bottom: 3px solid transparent; background: none; font: inherit; color: #b9c4d0; } .pt .pt-tabs button:hover { color: #fff; } .pt .pt-tabs .on { border-color: var(--c); background: var(--soft); color: #fff; }
.pt-tab { display: flex; flex-direction: column; gap: 8px; padding: 12px 16px 16px; }

/* tasks */
.pt-tk { border: 1px solid var(--ln2); border-radius: var(--r); background: var(--p2); } .pt-tk.use { border-color: var(--c); } .pt-tk.od { border-left: 3px solid var(--bad); background: color-mix(in srgb, var(--bad) 6%, var(--p2)); }
.pt-tr { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 7px; padding: 3px 6px 3px 10px; } .pt .pt-ck { flex: 1 1 200px; min-width: 0; min-height: 44px; display: flex; align-items: center; gap: 11px; padding: 0; border: 0; background: none; font: inherit; color: #fff; } .pt .pt-ck:disabled { opacity: 1; }
.pt-ck > i { flex: none; display: grid; place-items: center; width: 22px; height: 22px; border: 2px solid #7d8a99; border-radius: var(--r); font-style: normal; font-size: 15px; line-height: 1; color: #04140a; } .pt-ck.y > i { border-color: var(--ok); background: var(--ok); } .pt-ck:hover:not(:disabled) > i { border-color: #fff; }
.pt-ck > span { min-width: 0; display: flex; flex-direction: column; overflow-wrap: anywhere; font-size: 16px; line-height: 1.2; } .pt-ck.y .x { color: #b9c4d0; }
.pt-kids { display: flex; flex-direction: column; margin: 0 6px 8px 20px; border-left: 2px solid var(--ln); } .pt-kid > .pt-tr { padding: 0 0 0 22px; position: relative; } .pt-kid > .pt-tr::before { content: ""; position: absolute; left: 0; top: 21px; width: 13px; height: 2px; background: var(--ln); } .pt-kid .pt-ck > i { width: 18px; height: 18px; font-size: 12px; } .pt-kid .pt-ck > span { font-size: 15px; } .pt-kid.od .x { color: var(--bad); }
.pt-ed { display: flex; flex-wrap: wrap; align-items: end; gap: 8px; margin: 0; padding: 9px 10px; border-top: 1px solid var(--ln2); } .pt-ed label { flex: 1 1 120px; display: flex; flex-direction: column; font-size: 14px; color: var(--mut); } .pt-ed label.w { flex-basis: 100%; }
.pt-add { display: flex; flex-wrap: wrap; gap: 8px; margin: 0; } .pt-add input { flex: 1 1 200px; } .pt-kids .pt-add { margin: 6px 0 2px 22px; }

/* the other tabs */
.pt-gal { display: grid; grid-template-columns: repeat(auto-fill, minmax(150px, 1fr)); gap: 10px; } .pt-gal figure { position: relative; margin: 0; aspect-ratio: 16/10; overflow: hidden; border: 1px solid var(--ln2); border-radius: var(--r); } .pt-gal img { display: block; width: 100%; height: 100%; object-fit: cover; } .pt-gal figcaption { position: absolute; inset: auto 0 0; display: flex; justify-content: space-between; align-items: center; padding: 0 8px; background: rgb(0 0 0 / .78); } .pt .pt-gal figcaption .pt-lk { font-size: 14px; color: #fff; } .pt .pt-gal figcaption .late { color: #ff8a8a; }
.pt-up { position: relative; display: grid; place-items: center; aspect-ratio: 16/10; border: 2px dashed var(--c); border-radius: var(--r); text-align: center; color: var(--c); cursor: pointer; } .pt-up:hover { background: var(--soft); }
.pt-cm { display: flex; gap: 10px; } .pt-cm > div { flex: 1; min-width: 0; padding: 8px 12px; border: 1px solid var(--ln2); border-radius: var(--r); background: var(--p2); overflow-wrap: anywhere; } .pt-cm .h { display: flex; align-items: baseline; gap: 8px; } .pt-cm .h b { color: var(--c); } .pt-cm .h small { flex: 1; } .pt-cm .tx { white-space: pre-wrap; font-weight: 500; font-size: 16px; }
.pt-ln { display: flex; align-items: center; gap: 10px; padding: 6px 6px 6px 12px; border: 1px solid var(--ln2); border-radius: var(--r); background: var(--p2); } .pt-ln a { flex: 1; min-width: 0; overflow-wrap: anywhere; color: #fff; text-decoration: none; } .pt-ln a:hover { text-decoration: underline; } .pt-ln a small { display: block; }
.pt-lg { display: flex; gap: 8px; padding: 8px 0; border-bottom: 1px solid var(--ln2); } .pt-lg i { width: 22px; text-align: center; font-style: normal; } .pt-lg span { flex: 1; min-width: 0; overflow-wrap: anywhere; }

/* right side */
.pt-sd { flex: 1 1 290px; min-width: 0; display: flex; flex-direction: column; gap: 14px; } .pt-sd section { display: flex; flex-direction: column; gap: 8px; padding: 13px 14px; }
.pt-f { display: flex; align-items: center; min-height: 28px; } .pt-f > span:first-child { flex: none; width: 92px; color: var(--mut); } .pt-f > :last-child { flex: 1; min-width: 0; color: #fff; }
.pt-rd { border: 1px solid color-mix(in srgb, var(--am) 40%, transparent); border-radius: var(--r); background: color-mix(in srgb, var(--am) 4%, var(--p)); color: #c6d0da; } .pt-rd h3 { flex: 1; color: var(--am); } .pt-rd h3 svg { color: var(--am); } .pt-rd .bx { display: flex; flex-direction: column; gap: 6px; padding: 8px 10px; border: 1px solid var(--ln); border-radius: var(--r); background: var(--in); color: #c6d0da; } .pt-rd .bx b { min-width: 0; overflow-wrap: anywhere; font-family: var(--hd); color: #fff; } .pt-rd .bx div { display: flex; justify-content: space-between; gap: 10px; } .pt .pt-rd .pt-lk { color: var(--am); } .pt-rd .bx .pt-pr { flex: none; }
.pt .pt-sw { width: 52px; height: 28px; padding: 3px; border: 0; border-radius: 14px; background: #3b4754; } .pt-sw i { display: block; width: 22px; height: 22px; border-radius: 50%; background: #fff; } .pt .pt-sw[aria-checked=true] { background: color-mix(in srgb, var(--ok) 65%, #0b0f15); } .pt-sw[aria-checked=true] i { margin-left: 24px; }
.pt-av { flex: none; display: grid; place-items: center; border-radius: 50%; font-style: normal; font-weight: 700; color: #000; }
.pt-pp { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 10px; } .pt-pp > div { flex: 1 1 100px; min-width: 0; overflow-wrap: anywhere; line-height: 1.2; color: #fff; } .pt-pp > div small { display: block; } .pt-pp > div.pt-iv { flex: 1 0 100%; }
.pt-iv > div { display: flex; flex-wrap: wrap; gap: 6px; } .pt-iv .st { display: grid; grid-template-columns: repeat(3, 1fr); margin-bottom: 7px; font-size: 14px; color: var(--mut); } .pt-iv .st i { display: block; height: 5px; margin-bottom: 3px; background: #27313c; } .pt-iv .st .on { color: #fff; } .pt-iv .st .on i { background: var(--c); }

/* list view + board */
.pt-tw { overflow-x: auto; } .pt-tb { width: 100%; min-width: 760px; border-collapse: collapse; } .pt-tb th, .pt-tb td { padding: 9px 12px; border-bottom: 1px solid var(--ln2); text-align: left; font-weight: 600; } .pt-tb thead th { color: var(--c); } .pt-tb tbody tr:last-child > * { border-bottom: 0; } .pt-tb tbody tr:hover { background: var(--soft); } .pt .pt-tb .pt-lk { font-size: 16px; color: #fff; } .pt-tb .r { display: flex; align-items: center; gap: 10px; }
.pt-bd { display: grid; grid-template-columns: repeat(auto-fit, minmax(210px, 1fr)); gap: 12px; align-items: start; } .pt-bd section { display: flex; flex-direction: column; gap: 9px; padding: 12px; border: 1px solid color-mix(in srgb, var(--k) 40%, transparent); border-radius: var(--r); background: var(--p); } .pt-bd h2 { font-size: 16px; color: var(--i); }
.pt .pt-cd { overflow: hidden; display: flex; flex-direction: column; padding: 0; border: 1px solid var(--ln); border-radius: var(--r); background: var(--p2); font: inherit; color: #d6dde6; } .pt .pt-cd:hover { border-color: var(--c); } .pt-cd img { display: block; width: 100%; height: 70px; object-fit: cover; } .pt-cd > span { width: 100%; display: flex; flex-direction: column; gap: 7px; padding: 11px; } .pt-cd b { font-size: 16px; font-weight: 600; line-height: 1.2; overflow-wrap: anywhere; color: #fff; } .pt-cd .pt-pr { flex: none; width: 100%; } .pt-cd .r { display: flex; justify-content: space-between; gap: 8px; }

/* the Tracker menu is closed, or the window is too small for it: its choices move to two drop-down lists */
.pt .pt-mm { display: none; } .pt.nomenu .pt-nav { display: none; } .pt.nomenu .pt-bar .pt-sel { display: block; }
.pt-back { align-self: flex-start; display: none; } @container (max-width: 830px) { .pt-back { display: inline-flex; } }
@container (max-width: 900px) { .pt .pt-nav, .pt .pt-pm { display: none; } .pt .pt-bar .pt-sel { display: block; } .pt:not(.nomenu) .pt-mm { display: inline-flex; } }

/* clean up window */
.pt-cu { display: flex; flex-direction: column; gap: 10px; font-size: 15px; color: #d6dde6; } .pt-cu p { margin: 0; } .pt-cu b { color: #fff; } .pt-cu small { display: block; font-size: 13.5px; color: #93a1b0; }
.pt-cu label { display: flex; align-items: center; gap: 12px; min-height: 40px; padding: 5px 10px; cursor: pointer; } .pt-cu label[hidden] { display: none; } .pt-cu label > span { flex: 1; min-width: 0; } .pt-cu label > small:last-child { margin-left: auto; white-space: nowrap; } .pt-cu input[type="checkbox"] { flex: none; width: 19px; height: 19px; margin: 0; accent-color: #00d9ff; }
.pt-cu .ls { max-height: 42vh; overflow: auto; border: 1px solid rgb(0 217 255 / .25); } .pt-cu .ls label + label { border-top: 1px solid rgb(255 255 255 / .08); } .pt-cu .ls label:hover { background: rgb(0 217 255 / .08); } .pt-cu .al { background: rgb(0 217 255 / .06); }

/* the website page: the panel scrolls, and the Tracker menu takes the place of the side menu */
#panel-projects{margin:-24px;min-height:calc(100vh - 52px)}#${ROOT} .pt{min-height:calc(100vh - 52px)}#${ROOT} .pt-main{overflow:visible}#${ROOT} [hidden]{display:none}#${ROOT} .pt-ls,#${ROOT} .pt-dt{scroll-margin-top:64px}
#${ROOT} .pt-nav{overflow:visible}
@media(min-width:769px){.app-layout:has(#panel-projects:not(.hidden) .pt:not(.nomenu)) #sidebar{display:none}}
@media(max-width:768px){#panel-projects{margin:-16px -12px}#${ROOT} .pt .pt-mm,#${ROOT} .pt .pt-pm{display:none}#${ROOT} .pt-main{padding:0 12px 20px}#${ROOT} .pt-head{margin:0 -12px}}
.pj-ov .lk{background:none;border:0;color:#aebdcc;font:inherit;cursor:pointer}.pj-ov .lk:hover{color:#00D9FF}
.pj-ov{position:fixed;inset:0;z-index:9000;display:grid;place-items:center;background:rgba(0,0,0,.6);backdrop-filter:blur(2px)}
.pj-md{display:block;flex:0 0 auto;width:560px;max-width:94vw;max-height:90vh;overflow:auto;background:#0b0f15;border:1px solid #00D9FF;box-shadow:0 18px 50px rgba(0,0,0,.7),0 0 30px rgba(0,217,255,.2);animation:pjPop .18s ease-out}
@keyframes pjPop{from{transform:scale(.96);opacity:0}}@media(prefers-reduced-motion:reduce){.pj-md{animation:none}}
.pj-mh{display:flex;align-items:center;gap:8px;padding:8px 14px;border-bottom:1px solid rgba(0,217,255,.1);font:600 10px Rajdhani,sans-serif;letter-spacing:3px;color:#7d8a99;background:linear-gradient(90deg,rgba(0,217,255,.06),transparent)}.pj-mh img{width:22px;height:22px;object-fit:contain}.pj-mh button{margin-left:auto;background:none;border:none;color:#4b5765;cursor:pointer;font-size:12px}
.pj-mt{padding:14px 16px 0;font:700 17px Rajdhani,sans-serif;letter-spacing:2.5px;color:#fff}.pj-mb{padding:6px 16px 14px}.pj-mf{display:flex;justify-content:flex-end;gap:8px;padding:12px 16px;border-top:1px solid rgba(0,217,255,.1);background:#080b10}
.pj-mb .fld{width:100%;margin-bottom:0}.pj-mb .lbl{margin:12px 0 5px;font-size:13px;letter-spacing:.5px}.pj-ov .b{min-height:40px;font-size:13px;letter-spacing:.5px}.pj-mb input[type=date]{color-scheme:dark}.pj-mb .g2{display:grid;grid-template-columns:1fr 1fr;gap:10px}.pj-cv{height:110px;display:grid;place-items:center;border:1px dashed rgba(0,217,255,.25);cursor:pointer;font-size:11px;letter-spacing:1.5px;color:#7d8a99}.pj-cv span{background:#0009;padding:2px 8px}
.pv-o{text-align:left;border:1px solid rgba(0,217,255,.15);background:none;padding:8px 12px;cursor:pointer;font:inherit;color:inherit}.pv-o.on{border-color:#00D9FF;background:rgba(0,217,255,.1)}.pv-o b{display:block;font-weight:400;font-size:13px;letter-spacing:.5px;color:#fff}.pv-o.on b{color:#00D9FF}.pv-o small{font-size:13px;color:#aebdcc}
.pj-dd{border:1px solid rgba(0,217,255,.2);border-top:none;background:#070a0f}.pj-dd:empty{display:none}.pj-row{display:flex;align-items:center;gap:8px;width:100%;padding:6px 10px;background:none;border:none;border-bottom:1px solid rgba(255,255,255,.04);color:#fff;font:inherit;font-size:12.5px;text-align:left;cursor:pointer}.pj-row:hover{background:rgba(0,217,255,.08)}.pj-row[disabled]{opacity:.4;cursor:default}.pj-row small{margin-left:auto;font-size:12.5px;color:#aebdcc}.pj-row .av{width:22px;height:22px;font-size:8px}
.pj-sel .fld{width:auto}
`;

// 🔔 alert clicked → open that project (an unanswered invite shows its ACCEPT / DECLINE bar instead).
window.addEventListener("ws:open", (e) => {
  if (e.detail?.kind !== "project") return;
  window.showPanel?.("panel-projects");
  want = e.detail.id; // opened as soon as the newest data is here
  load().catch(() => {});
});

onReady(() => {
  root = mountPanel("panel-projects", ROOT, () => {
    load().catch((e) => notify("Projects did not load: " + e.message, 1));
    clearInterval(poll);
    poll = setInterval(() => { if (!document.getElementById("panel-projects")?.classList.contains("hidden")) load(true).catch(() => {}); else clearInterval(poll); }, 30000);
  });
  if (!root) return;
  addCss(ROOT, CSS);
  root.innerHTML = '<div class="empty" style="margin:24px">LOADING…</div>';
  bind();
});
