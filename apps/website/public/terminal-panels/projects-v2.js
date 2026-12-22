/**
 * WORKSPACE → PROJECT TRACKER v3 (approved mock 2026-12-22) — website Terminal.
 * Same data + rules as the Hub app: everything goes through /api/terminal/projects (lib/projects/core.ts).
 * NEEDS YOU (invites, my late and due tasks) · List + details, or a Board by status.
 * Details: tasks (+ sub-tasks, assignee, due), team, "On the roadmap", pictures, discussion (@ tag), activity.
 * 🔒 Private (owner only) or 👥 Invite only. Owner / Editor / Viewer. Alerts go to the 🔔 bell — no Discord DMs.
 */
import { addCss, ask, esc, mountPanel, notify, onReady, uploadImage } from "./_common.js";

const ROOT = "projV3";
const PRI = { high: ["▲ HIGH", "#ff4d4d"], med: ["■ MED", "#f59e0b"], low: ["▼ LOW", "#7d8a99"] };
const STAT = { active: ["ACTIVE", "#22e07a"], planning: ["PLANNING", "#00D9FF"], hold: ["ON HOLD", "#f59e0b"], done: ["DONE", "#9fb0c0"] };
const ROAD = { staff: "Staff only", surprise: "Surprise. Hidden until the reveal", sup: "Supporters" };
const ROLE = { owner: ["OWNER", "#c9a227"], editor: ["EDITOR", "#00D9FF"], viewer: ["VIEWER", "#7d8a99"], pending: ["PENDING", "#f59e0b"] };
const COLS = ["#00d9ff", "#22e07a", "#f59e0b", "#8b93f8", "#f472b6", "#2dd4bf", "#fb923c"];

let D = null, hot = null, open = null, filter = "all", q = "", tf = "all", busy = false, root = null, poll = null, runNo = 0, want = null, shown = null, missed = false, allTasks = false, view = "list";
try { if (localStorage.getItem("pj:view") === "board") view = "board"; } catch { /* storage off */ }
const drafts = new Map(); // unfinished task / comment text per project
const draft = (id) => { if (!drafts.has(id)) drafts.set(id, { title: "", assigneeUid: "", due: "", parent: "", cm: "", tags: [] }); return drafts.get(id); };
const today = () => new Date().toLocaleDateString("en-CA", { timeZone: "Europe/London" });
const day = (d) => (d ? new Date(`${d}T12:00:00`).toLocaleDateString("en-GB", { day: "numeric", month: "short" }) : "");
const ago = (iso) => { const m = Math.round((Date.now() - Date.parse(iso)) / 60000); return m < 1 ? "now" : m < 60 ? `${m} min` : m < 1440 ? `${Math.round(m / 60)} h` : `${Math.round(m / 1440)} d`; };
const ini = (n) => (String(n).replace(/^[A-Za-z0-9]+\.\s*/, "").replace(/["“”]/g, "").match(/\b\w/g) || ["?"]).slice(0, 2).join("").toUpperCase();
const name = (uid) => D?.people.find((x) => x.uid === uid)?.name || "Unknown";
const col = (uid) => COLS[[...String(uid)].reduce((s, c) => s + c.charCodeAt(0), 0) % COLS.length];
const av = (uid, s = 24) => `<i class="av" title="${esc(name(uid))}" style="width:${s}px;height:${s}px;font-size:${Math.round(s * 0.36)}px;background:${col(uid)}">${esc(ini(name(uid)))}</i>`;
const joined = (m) => (m.joinedISO && Date.now() - Date.parse(m.joinedISO) < 7 * 864e5 ? `Joined ${ago(m.joinedISO)} ago · `.replace("now ago", "just now") : "");
const inviteText = (m) => (m.seenISO ? `Seen ${ago(m.seenISO)} ago, no answer yet` : `Sent ${ago(m.atISO)} ago, not seen yet`).replace("now ago", "just now");
/** Owner's view of an unanswered invite: Sent → Seen → Joined, remind (once an hour, the server checks too), cancel. */
const inviteState = (m, priv) => {
  const last = Math.max(Date.parse(m.atISO) || 0, Date.parse(m.remindedISO || "") || 0), wait = Math.max(0, Math.ceil((last + 3600000 - Date.now()) / 60000));
  return `<div class="ivs"><div class="ivb" role="img" aria-label="${m.seenISO ? "Seen, not joined yet" : "Sent, not seen yet"}">${[["Sent", 1], ["Seen", m.seenISO], ["Joined", 0]].map(([l, on]) => `<span class="${on ? "on" : ""}"><i></i>${l}</span>`).join("")}</div>
    <button class="b cy" data-x="remind" data-at="${esc(m.atISO)}" data-u="${esc(m.uid)}" ${wait || priv ? "disabled" : ""}>${priv ? "PROJECT IS PRIVATE" : wait ? `REMIND IN ${wait} MIN` : "REMIND"}</button> <button class="b" data-x="cancelinv" data-at="${esc(m.atISO)}" data-u="${esc(m.uid)}">CANCEL INVITE</button></div>`;
};
const pct = (p) => { const t = p.tasks.filter((x) => !x.parent); return t.length ? Math.round((t.filter((x) => x.done).length / t.length) * 100) : p.status === "done" ? 100 : 0; };
const daysTo = (d) => Math.round((Date.parse(`${d}T12:00:00Z`) - Date.parse(`${today()}T12:00:00Z`)) / 864e5);
const dueText = (n) => (n < 0 ? `Overdue ${-n} day${n === -1 ? "" : "s"}` : n === 0 ? "Due today" : n === 1 ? "Due tomorrow" : `Due in ${n} days`);
const nextOf = (p) => (p.tasks.find((x) => !x.parent && !x.done) ?? p.tasks.find((x) => !x.done))?.title ?? (p.tasks.length ? "All tasks done" : "No tasks yet");
const agoText = (iso) => `${ago(iso)} ago`.replace("now ago", "just now");
const cap = (t) => t[0].toUpperCase() + t.slice(1);
const live = () => D.projects.filter((p) => p.myRole !== "pending"); // an invite must be accepted first
const found = () => live().filter((x) => (filter === "all" || (filter === "mine" ? x.myRole === "owner" : x.myRole !== "owner")) && `${x.title} ${x.description}`.toLowerCase().includes(q.trim().toLowerCase()));
/** The project shown on the right: the one you opened. When a search or filter hides it: the first match, and it comes back when you clear the search. */
const cur = () => { if (!D) return undefined; const l = found(); return l.find((p) => p.id === open) ?? l.find((p) => p.id === shown) ?? Object.keys(STAT).map((k) => l.find((p) => p.status === k)).find(Boolean); };

/** auto = a refresh nobody asked for: it waits while a drop-down or date picker is in use, because drawing would close it. */
async function load(auto) {
  const n = ++runNo;
  const r = await fetch("/api/terminal/projects", { cache: "no-store" });
  const b = await r.json().catch(() => ({}));
  if (n !== runNo) return; // a newer answer is on its way
  if (!r.ok) throw new Error(b.error || `Error ${r.status}`);
  const f = document.activeElement;
  if (auto && !want && root?.contains(f) && (f.tagName === "SELECT" || f.type === "date")) { missed = true; return; } // D stays too: what you see is what a click changes
  D = b; missed = false;
  if (want) { const id = want; hot = id; go(id); (root?.querySelector(".inv.hot") || root?.querySelector(".dt"))?.scrollIntoView({ block: "start" }); return; } // opened from an alert
  draw(); // unfinished text and the keyboard stay (see draw)
}
async function run(body, quiet = false) {
  busy = true;
  try {
    const r = await fetch("/api/terminal/projects", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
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

/* ───────── needs you ───────── */
function needs() {
  const inv = D.projects.filter((x) => x.myRole === "pending");
  const tasks = live().filter((x) => x.status !== "done").flatMap((x) => x.tasks.filter((k) => !k.done && k.due && k.assigneeUid === D.me && daysTo(k.due) <= 3).map((k) => ({ k, x, n: daysTo(k.due) }))).sort((a, b) => a.n - b.n);
  if (!inv.length && !tasks.length) return "";
  const shown = allTasks ? tasks : tasks.slice(0, 6);
  return `<section class="ny" aria-label="Needs you"><h2>NEEDS YOU</h2>${inv.map((x) => { const m = x.members.find((y) => y.uid === D.me) || {};
    return `<div class="inv${x.id === hot ? " hot" : ""}" role="alert"><div><b>${esc(name(m.invitedBy))} invited you to ${esc(x.title)}</b><span>As ${m.role === "viewer" ? "viewer: you can read and comment." : "editor: you can add and finish tasks."}${m.message ? ` “${esc(m.message)}”` : ""}${m.atISO ? " " + agoText(m.atISO) : ""}</span></div>
      <button class="bt" data-x="decline" data-id="${esc(x.id)}" data-at="${esc(m.atISO || "")}">Decline</button><button class="bt yes" data-x="accept" data-id="${esc(x.id)}" data-at="${esc(m.atISO || "")}">Accept and open</button></div>`; }).join("")}
    ${tasks.length ? `<div class="nt">${shown.map(({ k, x, n }) => `<button data-open="${esc(x.id)}" data-t="${esc(k.id)}" title="${esc(x.title)}"><b style="color:${n < 0 ? "#ff6b6b" : "#f59e0b"}">${dueText(n)}</b> · ${esc(k.title)}</button>`).join("")}${tasks.length > shown.length ? `<button data-x="moretasks" style="color:#00D9FF">+ ${tasks.length - shown.length} more</button>` : ""}</div>` : ""}</section>`;
}

/* ───────── list + board ───────── */
const bar = (p) => `<span class="prog" aria-hidden="true"><i style="width:${pct(p)}%;background:${STAT[p.status][1]}"></i></span>`;
function dueOf(p) {
  const t = today(), n = p.status === "done" ? 0 : p.tasks.filter((k) => !k.done && k.due && k.due < t).length;
  if (n) return `<span class="late">⚠ ${n} overdue</span>`;
  return p.status === "done" ? "<span>Finished</span>" : p.status === "hold" ? "<span>Paused</span>" : p.deadline ? `<span${p.deadline < t ? ' class="late"' : ""}>Due ${day(p.deadline)}</span>` : "<span>No date</span>";
}
const lock = (p) => (p.privacy === "private" ? "🔒 " : "");
function listHtml(c) {
  const l = found();
  return `<nav class="ls" aria-label="Projects">${Object.entries(STAT).map(([k, [n, col1]]) => { const it = l.filter((p) => p.status === k); return it.length ? `<div><span class="gl" style="color:${col1}">${n} · ${it.length}</span>${it.map((p) => `<button class="li${p.id === c?.id ? " on" : ""}" data-open="${esc(p.id)}" ${p.id === c?.id ? 'aria-current="true"' : ""}><span class="r1"><b>${lock(p)}${esc(p.title)}</b><span>${pct(p)}%</span></span>${bar(p)}<span class="r2"><span class="nx">${esc(nextOf(p))}</span>${dueOf(p)}</span></button>`).join("")}</div>` : ""; }).join("")}</nav>`;
}
function boardHtml() {
  const l = found();
  return `<div class="bd">${Object.entries(STAT).map(([k, [n, col1]]) => { const it = l.filter((p) => p.status === k);
    return `<section aria-label="${n}"><h2 style="color:${col1}">${n} · ${it.length}</h2>${it.map((p) => `<button class="cd" data-open="${esc(p.id)}">${p.cover ? `<span class="cv" aria-hidden="true" style="background:url('${esc(p.cover)}') center/cover"></span>` : ""}<span class="in"><b>${lock(p)}${esc(p.title)}</b><span class="nx2">${esc(nextOf(p))}</span>${bar(p)}<span class="r2"><span>${pct(p)}%</span>${dueOf(p)}</span></span></button>`).join("") || '<p class="no">None</p>'}</section>`; }).join("")}</div>`;
}

/* ───────── one project ───────── */
function detail(x) {
  const t = today(), role = x.myRole, owner = role === "owner", edit = owner || role === "editor", dr = draft(x.id);
  const team = [x.ownerUid, ...x.members.filter((m) => m.status === "active").map((m) => m.uid)];
  const top = x.tasks.filter((k) => !k.parent), n = x.deadline ? daysTo(x.deadline) : null, road = x.road;
  const show = (k) => tf === "all" || (tf === "mine" ? k.assigneeUid === D.me : tf === "open" ? !k.done : k.done);
  const opts = (sel) => `<option value="">Nobody yet</option>${team.map((u) => `<option value="${esc(u)}" ${u === sel ? "selected" : ""}>${esc(name(u))}</option>`).join("")}`;
  const task = (k, sub) => { const kids = x.tasks.filter((c) => c.parent === k.id), late = !k.done && k.due && k.due < t;
    return `<div class="tk${sub ? " kid" : ""}${late ? " od" : ""}"><button class="cb ${k.done ? "y" : ""}" role="checkbox" aria-checked="${k.done}" aria-label="${esc(k.title)}: ${k.done ? "done" : "not done"}" data-x="tick" data-t="${esc(k.id)}" ${edit ? "" : "disabled"}><i>${k.done ? "✓" : ""}</i></button>
      <span class="tt ${k.done ? "dn" : ""}">${esc(k.title)}</span>${kids.length ? `<small>${kids.filter((c) => c.done).length} of ${kids.length}</small>` : ""}${k.priority === "high" && !k.done ? '<small style="color:#ff6b6b">▲ High</small>' : ""}
      ${k.due ? `<span class="due" style="color:${late ? "#ff6b6b" : k.done ? "#7d8a99" : "#f59e0b"}">${late ? "⚠ " + dueText(daysTo(k.due)) : day(k.due)}</span>` : ""}
      ${edit ? `<select class="asg" data-x="assign" data-t="${esc(k.id)}" aria-label="Who does ${esc(k.title)}">${opts(k.assigneeUid)}</select><button class="del" data-x="deltask" data-t="${esc(k.id)}" aria-label="Delete ${esc(k.title)}">✕</button>` : k.assigneeUid ? `<small>${esc(name(k.assigneeUid))}</small>` : ""}</div>
      ${kids.filter(show).map((c) => task(c, true)).join("")}`; };
  return `<article class="dt" aria-label="${esc(x.title)}"><header style="${x.cover ? `background:linear-gradient(90deg,#0b1720f5 35%,#0b1720a0),url('${esc(x.cover)}') center/cover` : ""}">
      <span class="mt"><b style="color:${STAT[x.status][1]}">${STAT[x.status][0]}</b> · ${esc(x.category)} · Owner ${esc(name(x.ownerUid))} · ${x.privacy === "private" ? "🔒 Private" : "Invite only"}${x.priority === "high" ? ' · <span class="late">▲ High priority</span>' : ""}</span>
      <h2>${esc(x.title)}</h2>${n !== null && x.status !== "done" ? `<span style="color:${n < 0 ? "#ff6b6b" : "#f59e0b"}">${n < 0 ? `Deadline was ${day(x.deadline)}, ${-n} day${n === -1 ? "" : "s"} late` : `Due ${day(x.deadline)} (${n === 0 ? "today" : `${n} day${n === 1 ? "" : "s"}`})`}</span>` : ""}
      <p class="desc">${x.description ? esc(x.description) : '<span class="dim">No description yet.</span>'}</p>
      <div class="ac">${owner ? '<button class="bt" data-x="edit">Edit</button><label class="bt fl">Change cover<input type="file" class="sr" accept="image/*" data-up="cover"></label><button class="bt red" data-x="delproj">Delete</button>' : '<button class="bt am" data-x="leave">Leave project</button>'}</div></header>
    <div class="bdy"><section aria-label="Tasks"><div class="hh"><h3>Tasks <span>${top.filter((k) => k.done).length} of ${top.length}${top.length < x.tasks.length ? " main tasks" : ""} done</span></h3>${["all", "mine", "open", "done"].map((k) => `<button class="ch ${tf === k ? "on" : ""}" data-tf="${k}" aria-pressed="${tf === k}">${cap(k)}</button>`).join("")}</div>
      ${top.filter((k) => show(k) || x.tasks.some((c) => c.parent === k.id && show(c))).map((k) => task(k)).join("") || (top.length ? "" : '<p class="no">No tasks yet</p>')}
      ${edit ? `<form class="add" data-form="task"><input class="fld all" name="title" data-d="title" maxlength="200" placeholder="Add a task" aria-label="New task" value="${esc(dr.title)}"><select class="fld" name="assigneeUid" data-d="assigneeUid" aria-label="Who does it">${opts(dr.assigneeUid)}</select><input class="fld" type="date" name="due" data-d="due" aria-label="Due date" value="${esc(dr.due)}">
        <select class="fld pr" name="parent" data-d="parent" aria-label="Part of"><option value="">Main task</option>${top.map((k) => `<option value="${esc(k.id)}" ${dr.parent === k.id ? "selected" : ""}>Part of: ${esc(k.title.slice(0, 30))}</option>`).join("")}</select><button class="bt cy" data-x="addtask">Add</button></form>` : ""}</section>
    <div class="two"><section class="tm" aria-label="Team"><h3>Team</h3>${[{ uid: x.ownerUid, role: "owner", status: "active" }, ...x.members].map((m) => { const r = m.status === "pending" ? "pending" : m.role, mine = x.tasks.filter((k) => k.assigneeUid === m.uid);
      return `<div class="mem ${m.status === "pending" && owner ? "own" : ""}">${av(m.uid, 30)}<div><span>${esc(name(m.uid))}</span><small>${m.status === "pending" ? (owner ? inviteText(m) : "Invited, no answer yet") : r === "viewer" ? `${joined(m)}Reads and comments` : `${joined(m)}${mine.length} task${mine.length === 1 ? "" : "s"}, ${mine.filter((k) => k.done).length} done`}</small></div>
        ${owner && m.status === "pending" ? inviteState(m, x.privacy === "private") : owner && m.uid !== x.ownerUid ? `<select class="rs" data-x="role" data-u="${esc(m.uid)}" style="color:${ROLE[r][1]};border-color:${ROLE[r][1]}66" aria-label="Role for ${esc(name(m.uid))}"><option value="editor" ${m.role === "editor" ? "selected" : ""}>Editor</option><option value="viewer" ${m.role === "viewer" ? "selected" : ""}>Viewer</option><option value="owner">Make owner</option><option value="remove">Remove</option></select>`
          : `<span class="rb" style="color:${ROLE[r][1]}">${cap(r)}</span>`}</div>`; }).join("")}${owner ? '<button class="bt cy" data-x="invite">Invite people</button>' : ""}</section>
      ${D.road ? `<section class="rd" aria-label="On the roadmap"><h3>${road ? "On the roadmap" : "Not on the roadmap"}</h3>${road ? `<span>${road.title !== x.title ? esc(road.title) + ". " : ""}List: ${esc(ROAD[road.list] || road.list)}${road.when ? `. Target: ${esc(road.when)}` : ""}</span><small>Progress updates the roadmap automatically. Tasks, comments and team stay private.</small>` : "<small>To show it there, open the roadmap, add a point and pick this project in “Linked project”.</small>"}<button data-x="road" data-id="${esc(road?.id || "")}">${road ? "Open this point on the roadmap →" : "Open the roadmap →"}</button></section>` : ""}</div>
    <section aria-label="Pictures"><h3>Pictures <span>${x.images.length}</span></h3><div class="gal" data-drop="${edit ? 1 : 0}">${x.images.map((im) => `<figure><a href="${esc(im.url)}" target="_blank" rel="noopener"><img src="${esc(im.url)}" alt="${esc(im.name || "Project picture")}" loading="lazy"></a>
      ${edit ? `<figcaption>${owner && x.cover !== im.url ? `<button data-x="setcover" data-u="${esc(im.url)}">Make cover</button>` : `<span class="cy">${x.cover === im.url ? "Cover" : ""}</span>`}<button class="late" data-x="delimg" data-u="${esc(im.url)}">Remove</button></figcaption>` : ""}</figure>`).join("")}
      ${edit ? '<label class="upl">＋ Upload or drop<input type="file" class="sr" accept="image/*" multiple data-up="images"></label>' : x.images.length ? "" : '<span class="dim">No pictures yet</span>'}</div></section>
    <section aria-label="Discussion"><h3>Discussion <span>team only</span></h3>${x.comments.map((c) => `<div class="cm">${av(c.uid, 28)}<div class="cb2"><div class="ct"><b>${esc(name(c.uid))}</b><small>${agoText(c.atISO)}</small>${owner || c.uid === D.me ? `<button class="del" data-x="delcm" data-c="${esc(c.id)}">Delete</button>` : ""}</div><div>${esc(c.text).replace(/\n/g, "<br>")}</div></div></div>`).join("")}
      <div class="add"><textarea class="fld gr" data-d="cm" rows="2" maxlength="2000" placeholder="Write a comment" aria-label="Comment">${esc(dr.cm)}</textarea><div class="tg"><select class="fld" data-x="tag" aria-label="Tag someone, they get an alert"><option value="">@ Tag someone</option>${team.filter((u) => u !== D.me).map((u) => `<option value="${esc(u)}">${esc(name(u))}</option>`).join("")}</select><button class="bt cy" data-x="post">Post</button></div></div></section>
    <section aria-label="Activity"><h3>Activity <span>started ${day(x.createdAtISO.slice(0, 10))}, ${PRI[x.priority][0].slice(2).toLowerCase()} priority</span></h3>${[...x.activity].reverse().slice(0, 12).map((a) => `<div class="fd"><i aria-hidden="true">${esc(a.icon)}</i><span>${esc(a.text)}</span><small>${ago(a.atISO)}</small></div>`).join("")}</section></div></article>`;
}

const keyOf = (el) => [el.id, el.name || "", ...["x", "id", "t", "u", "c", "d", "f", "tf", "v", "open", "up"].map((k) => el.dataset[k] || ""), el.getAttribute("href") || ""].join("|");
function draw() {
  if (!root || !D) return;
  // Keep the keyboard, the text cursor and an open picker's place where they were. Text in boxes comes from drafts.
  const f = document.activeElement, k = root.contains(f) && f !== root ? keyOf(f) : null, at = k && "selectionStart" in f ? [f.selectionStart, f.selectionEnd] : null, c = cur(), any = found().length;
  shown = c?.id ?? null; open ??= shown; // a refresh never swaps the project you are looking at
  root.innerHTML = `<div class="tp"><div class="h1">PROJECT TRACKER</div>${[["list", "List + details"], ["board", "Board"]].map(([v, l]) => `<button class="bt ${view === v ? "on" : ""}" data-v="${v}" aria-pressed="${view === v}">${l}</button>`).join("")}<button class="bt gd" data-x="new">＋ New project</button></div>
    ${needs()}<div class="flt"><label>Find a project<input class="fld" id="pjQ" value="${esc(q)}"></label>${[["all", "All"], ["mine", "Mine"], ["invited", "Shared with me"]].map(([v, l]) => `<button class="ch ${filter === v ? "on" : ""}" data-f="${v}" aria-pressed="${filter === v}">${l}</button>`).join("")}</div>
    ${any ? "" : `<p class="no bx">${live().length ? "No project matches. Clear the search or pick All." : "No projects yet. Press ＋ New project."}</p>`}
    ${view === "board" ? (any ? boardHtml() : "") : `<div class="sp2">${any ? listHtml(c) : ""}${c ? detail(c) : ""}</div>`}`;
  if (k) { const el = [...root.querySelectorAll("button,input,select,textarea,a")].find((b) => keyOf(b) === k); if (el) { el.focus({ preventScroll: true }); if (at && at[0] !== null) try { el.setSelectionRange(at[0], at[1]); } catch { /* not a text box */ } } }
}
function setView(v) { view = v; try { localStorage.setItem("pj:view", v); } catch { /* storage off */ } }
function go(id) { want = null; open = id; if (!found().some((p) => p.id === id)) { q = ""; filter = "all"; } tf = "all"; setView("list"); draw(); root.querySelector(".dt")?.scrollIntoView({ block: "nearest" }); }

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

function projForm(p) {
  const v = { title: p?.title || "", description: p?.description || "", category: p?.category || "Operations", priority: p?.priority || "med", status: p?.status || "planning", deadline: p?.deadline || "", privacy: p?.privacy || "invite", cover: p?.cover || "" };
  const sel = (k, opts) => `<select class="fld" data-k="${k}">${opts.map(([val, l]) => `<option value="${val}" ${v[k] === val ? "selected" : ""}>${l}</option>`).join("")}</select>`;
  modal(p ? "✎ EDIT PROJECT" : "＋ NEW PROJECT", `
    <label class="lbl">COVER IMAGE</label><label class="pj-cv" style="${v.cover ? `background:url('${esc(v.cover)}') center/cover` : ""}"><span>${v.cover ? "📷 CHANGE" : "📷 ADD A COVER (OPTIONAL)"}</span><input type="file" accept="image/*" hidden data-k="coverfile"></label>
    <label class="lbl" for="pjT">NAME</label><input class="fld" id="pjT" data-k="title" maxlength="80" value="${esc(v.title)}">
    <label class="lbl" for="pjD">DESCRIPTION</label><textarea class="fld" id="pjD" data-k="description" rows="5" maxlength="5000">${esc(v.description)}</textarea>
    <div class="g2"><div><label class="lbl">CATEGORY</label>${sel("category", D.categories.map((c) => [c, c]))}</div><div><label class="lbl">DEADLINE (OPTIONAL)</label><input class="fld" type="date" data-k="deadline" value="${esc(v.deadline)}"></div>
      <div><label class="lbl">STATUS</label>${sel("status", Object.entries(STAT).map(([k, [l]]) => [k, l]))}</div><div><label class="lbl">PRIORITY</label>${sel("priority", Object.entries(PRI).map(([k, [l]]) => [k, l]))}</div></div>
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
function bind() {
  root.addEventListener("click", async (e) => {
    const el = e.target.closest("[data-x],[data-open],[data-f],[data-tf],[data-v]");
    if (!el) return;
    if (el.dataset.open) return go(el.dataset.open);
    if (el.dataset.v) { setView(el.dataset.v); return draw(); }
    if (el.dataset.f) { filter = el.dataset.f; draw(); return; }
    if (el.dataset.tf) { tf = el.dataset.tf; draw(); return; }
    const x = el.dataset.x, p = cur();
    if (x === "new") return projForm(null);
    if (x === "moretasks") { allTasks = true; return draw(); }
    if (x === "road") { window.showPanel?.("panel-roadmap"); if (el.dataset.id) window.dispatchEvent(new CustomEvent("ws:open", { detail: { kind: "point", id: el.dataset.id } })); return; }
    if (busy) return;
    if (x === "accept" || x === "decline") {
      const r = await run({ action: "respond", id: el.dataset.id, accept: x === "accept", ...(el.dataset.at ? { inviteAt: el.dataset.at } : {}) });
      window.dispatchEvent(new CustomEvent("ws:counts"));
      if (r && x === "accept") go(el.dataset.id);
      return;
    }
    if (!p) return;
    if (x === "edit") return projForm(p);
    if (x === "invite") return inviteBox(p);
    if (x === "tick") { const k = p.tasks.find((t) => t.id === el.dataset.t); return run({ action: "task.update", id: p.id, taskId: k.id, patch: { done: !k.done } }, true); }
    if (x === "deltask") { const k = p.tasks.find((t) => t.id === el.dataset.t), kids = p.tasks.filter((c) => c.parent === k.id).length;
      if (await ask({ kind: "danger", title: "DELETE TASK?", item: k.title, body: kids ? `Its ${kids} sub-task(s) are deleted too.` : "", go: "🗑 DELETE" })) run({ action: "task.delete", id: p.id, taskId: k.id }, true); return; }
    if (x === "delimg") { if (await ask({ kind: "danger", title: "REMOVE IMAGE?", body: "It is removed from this project.", go: "🗑 REMOVE" })) run({ action: "image.remove", id: p.id, url: el.dataset.u }, true); return; }
    if (x === "setcover") return run({ action: "update", id: p.id, cover: el.dataset.u });
    if (x === "delcm") return run({ action: "comment.delete", id: p.id, commentId: el.dataset.c }, true);
    if (x === "post") { const dr = draft(p.id), sent = dr.cm; if (!sent.trim()) return;
      const r = await run({ action: "comment", id: p.id, text: sent, mentions: dr.tags.filter((u) => sent.includes("@" + name(u))) }, true); if (r && dr.cm === sent) { dr.cm = ""; dr.tags = []; draw(); } return; }
    if (x === "remind") return run({ action: "invite.remind", id: p.id, uid: el.dataset.u, inviteAt: el.dataset.at });
    if (x === "cancelinv") {
      const u = el.dataset.u, inviteAt = el.dataset.at;
      if (await ask({ kind: "warn", title: "CANCEL THE INVITE?", item: name(u), body: `They can no longer join ${p.title} with this invite.`, go: "CANCEL INVITE" })) run({ action: "invite.cancel", id: p.id, uid: u, inviteAt });
      return;
    }
    if (x === "delproj") { if (await ask({ kind: "danger", title: "DELETE PROJECT?", item: p.title, body: "All tasks, images and comments are removed. This can't be undone.", go: "DELETE PROJECT" })) { const r = await run({ action: "delete", id: p.id }); if (r) { drafts.delete(p.id); open = null; draw(); } } return; }
    if (x === "leave") { if (await ask({ kind: "warn", title: "LEAVE PROJECT?", item: p.title, body: "Your tasks become unassigned.", go: "➖ LEAVE" })) { const r = await run({ action: "leave", id: p.id }); if (r) { open = null; draw(); } } return; }
  });
  root.addEventListener("change", async (e) => {
    const p = cur(), el = e.target;
    if (el.id === "pjQ") return;
    if (el.dataset.up && p && el.files?.length) {
      if (el.dataset.up === "cover") { try { notify("⇪ UPLOADING COVER"); const u = (await uploadImage(el.files[0], "505th_projects")).secure_url; run({ action: "update", id: p.id, cover: u }); } catch (err) { notify("UPLOAD FAILED: " + err.message, 1); } }
      else addImages(el.files, p);
      el.value = ""; return;
    }
    if (!p) return;
    if (el.dataset.x === "assign") return run({ action: "task.update", id: p.id, taskId: el.dataset.t, patch: { assigneeUid: el.value } }, true);
    if (el.dataset.x === "tag" && el.value) { const u = el.value, dr = draft(p.id); dr.tags = [...new Set([...dr.tags, u])]; dr.cm += `${dr.cm && !dr.cm.endsWith(" ") ? " " : ""}@${name(u)} `; draw(); const c = root.querySelector('[data-d="cm"]'); c.focus(); c.setSelectionRange(dr.cm.length, dr.cm.length); return; }
    if (el.dataset.x === "role") {
      const u = el.dataset.u, v = el.value;
      if (v === "remove") { if (await ask({ kind: "danger", title: `REMOVE ${name(u).toUpperCase()}?`, body: `They lose access to ${p.title}. Their tasks become unassigned.`, go: "✕ REMOVE" })) run({ action: "member", id: p.id, uid: u, remove: true }); else draw(); }
      else if (v === "owner") { if (await ask({ kind: "warn", title: "HAND OVER OWNERSHIP?", body: `${name(u)} becomes the owner of ${p.title}. You become an editor.`, go: "★ HAND OVER" })) run({ action: "transfer", id: p.id, uid: u }); else draw(); }
      else run({ action: "member", id: p.id, uid: u, role: v });
    }
  });
  root.addEventListener("input", (e) => {
    if (e.target.id === "pjQ") { q = e.target.value; return draw(); }
    const p = cur(); if (p && e.target.dataset.d) draft(p.id)[e.target.dataset.d] = e.target.value;
  });
  root.addEventListener("submit", async (e) => {
    const f = e.target.closest('[data-form="task"]'), p = cur();
    if (!f) return;
    e.preventDefault();
    if (!p || busy) return;
    const dr = draft(p.id), sent = dr.title;
    if (!sent.trim()) return;
    const r = await run({ action: "task.add", id: p.id, title: sent, assigneeUid: dr.assigneeUid, due: dr.due, parent: p.tasks.some((k) => k.id === dr.parent && !k.parent) ? dr.parent : null }, true);
    if (r && dr.title === sent) { dr.title = ""; draw(); }
  });
  root.addEventListener("focusout", () => { if (missed) { missed = false; setTimeout(() => load(true).catch(() => {}), 150); } }); // the refresh that waited
  root.addEventListener("dragover", (e) => { if (e.target.closest('[data-drop="1"]')) e.preventDefault(); });
  root.addEventListener("drop", (e) => { const g = e.target.closest('[data-drop="1"]'), p = cur(); if (!g || !p) return; e.preventDefault(); addImages(e.dataTransfer.files, p); });
}

const CSS = `
#${ROOT}{font-size:14px}#${ROOT} .fld{min-height:42px;padding:7px 12px;background:#070a0f;border:1px solid rgba(0,217,255,.3);font:inherit;font-size:13.5px;color:#fff}.pj-ov .fld{background:#070a0f;border:1px solid var(--l2);padding:7px 10px;font:inherit;font-size:13px;color:#d6dde6}#${ROOT} input[type=date]{color-scheme:dark}#${ROOT} textarea.fld{resize:vertical}
#${ROOT} button{font:inherit;cursor:pointer}#${ROOT} button:disabled{opacity:.45;cursor:default}#${ROOT} :focus-visible,#${ROOT} .fl:focus-within,#${ROOT} .upl:focus-within{outline:2px solid #f59e0b;outline-offset:2px}#${ROOT} .sr{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);opacity:0}
#${ROOT} .tp{display:flex;flex-wrap:wrap;gap:10px;align-items:center;margin-bottom:16px}#${ROOT} .tp .h1{border:0;padding:0;margin-right:auto}
#${ROOT} .bt{position:relative;min-height:42px;padding:6px 16px;background:none;border:1px solid rgba(255,255,255,.2);color:#d6dde6;font-size:13.5px}#${ROOT} .bt:hover:not(:disabled){border-color:#00D9FF}#${ROOT} .bt.on{border-color:#00D9FF;background:rgba(0,217,255,.15);color:#fff}#${ROOT} .bt.cy{border-color:#00D9FF;background:rgba(0,217,255,.1);color:#00D9FF}#${ROOT} .bt.gd{border-color:#c9a227;background:rgba(201,162,39,.18);color:#f0d070}#${ROOT} .bt.red{border-color:rgba(255,77,77,.6);color:#ff4d4d}#${ROOT} .bt.am{border-color:rgba(245,158,11,.6);color:#f59e0b}#${ROOT} .bt.yes{border-color:#22e07a;background:#22e07a;color:#04150b;font-weight:700}#${ROOT} .fl{display:inline-flex;align-items:center;cursor:pointer}
#${ROOT} .late{color:#ff6b6b!important}#${ROOT} .dim,.pj-ov .dim{color:#aebdcc}#${ROOT} small{font-size:12.5px;color:#aebdcc}#${ROOT} .no{margin:0;padding:12px;text-align:center;color:#aebdcc}#${ROOT} .no.bx{padding:30px;border:1px solid rgba(255,255,255,.1);background:var(--p)}
#${ROOT} h2,#${ROOT} h3{margin:0;font-family:Rajdhani,sans-serif;font-weight:700}#${ROOT} h3{font-size:17px;color:#00D9FF;margin-bottom:6px}#${ROOT} h3 span{font-weight:400;color:#aebdcc}
#${ROOT} .ny{display:flex;flex-direction:column;gap:10px;margin-bottom:16px;padding:14px 16px;border:1px solid rgba(245,158,11,.5);background:rgba(245,158,11,.05)}#${ROOT} .ny h2{font-size:16px;letter-spacing:2px;color:#f59e0b}
#${ROOT} .inv{display:flex;flex-wrap:wrap;align-items:center;gap:12px;padding:12px 14px;border:1px solid rgba(0,217,255,.35);background:#0e151c}#${ROOT} .inv.hot{border-color:#f59e0b}#${ROOT} .inv>div{flex:1 1 300px;min-width:0;overflow-wrap:anywhere;color:#aeb9c4;font-size:13.5px}#${ROOT} .inv b{display:block;font:700 17px/1.2 Rajdhani,sans-serif;color:#fff}
#${ROOT} .nt{display:flex;flex-wrap:wrap;gap:4px 24px}#${ROOT} .nt button{min-height:34px;padding:0;background:none;border:0;color:#d6dde6;text-align:left}#${ROOT} .nt button:hover{text-decoration:underline}#${ROOT} .nt b{font-weight:400}
#${ROOT} .flt{display:flex;flex-wrap:wrap;gap:10px;align-items:flex-end;margin-bottom:16px}#${ROOT} .flt label{flex:1 1 220px;font-size:13px;color:#aebdcc}#${ROOT} .flt .fld{display:block;width:100%;margin-top:4px}
#${ROOT} .ch{min-height:42px;padding:4px 14px;border:1px solid rgba(255,255,255,.15);background:none;color:#aebdcc;font-size:13px}#${ROOT} .ch.on{border-color:#00D9FF;color:#00D9FF}#${ROOT} .hh .ch{min-height:34px;padding:2px 12px;font-size:12.5px}
#${ROOT} .sp2{display:flex;flex-wrap:wrap;gap:16px;align-items:flex-start}#${ROOT} .ls{flex:1 1 300px;min-width:0;display:flex;flex-direction:column;gap:14px}#${ROOT} .ls>div{display:flex;flex-direction:column;gap:6px}#${ROOT} .gl{font-size:13px;letter-spacing:2px}
#${ROOT} .li{display:flex;flex-direction:column;gap:7px;width:100%;padding:10px 13px;border:1px solid rgba(255,255,255,.12);background:var(--p);color:#d6dde6;text-align:left}#${ROOT} .li:hover,#${ROOT} .cd:hover{border-color:#00D9FF}#${ROOT} .li.on{border-color:#00D9FF;background:rgba(0,217,255,.12);box-shadow:inset 4px 0 0 #00D9FF}#${ROOT} .li b,#${ROOT} .cd b{min-width:0;font:700 17px/1.2 Rajdhani,sans-serif;color:#fff;overflow-wrap:anywhere}
#${ROOT} .r1,#${ROOT} .r2{display:flex;justify-content:space-between;gap:10px;width:100%;font-size:13px}#${ROOT} .r2{color:#aebdcc}#${ROOT} .r2>:last-child{white-space:nowrap}#${ROOT} .nx{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}#${ROOT} .prog{display:block;width:100%;height:8px;background:#27343e}#${ROOT} .prog i{display:block;height:100%}
#${ROOT} .bd{display:grid;grid-template-columns:repeat(auto-fit,minmax(230px,1fr));gap:14px;align-items:start}#${ROOT} .bd section{display:flex;flex-direction:column;gap:10px;padding:12px;border:1px solid rgba(0,217,255,.18);background:var(--p)}#${ROOT} .bd h2{font-size:16px;letter-spacing:2px}#${ROOT} .cd{padding:0;border:1px solid rgba(255,255,255,.12);background:#0e151c;color:#d6dde6;text-align:left}#${ROOT} .cv{display:block;height:70px}#${ROOT} .in{display:flex;flex-direction:column;gap:7px;padding:12px}#${ROOT} .nx2{font-size:13px;color:#aebdcc;overflow-wrap:anywhere}
#${ROOT} .av,.pj-ov .av{display:inline-grid;place-items:center;border-radius:50%;font-style:normal;font-weight:700;color:#000;flex-shrink:0}
#${ROOT} .dt{flex:2 1 460px;min-width:0;border:1px solid rgba(0,217,255,.3);background:var(--p)}#${ROOT} .dt header{display:flex;flex-direction:column;gap:8px;padding:16px 20px;border-bottom:1px solid rgba(0,217,255,.18);background:#0c1a24;font-size:13.5px}#${ROOT} .mt{font-size:13px;color:#aeb9c4}#${ROOT} .mt b{font-weight:400}#${ROOT} .dt h2{font-size:26px;line-height:1.15;color:#fff;overflow-wrap:anywhere}#${ROOT} .desc{margin:0;white-space:pre-wrap;overflow-wrap:anywhere;font-size:14.5px;color:#d6dde6}#${ROOT} .ac{display:flex;flex-wrap:wrap;gap:8px}
#${ROOT} .bdy{display:flex;flex-direction:column;gap:20px;padding:16px 20px}#${ROOT} .hh{display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin-bottom:8px}#${ROOT} .hh h3{margin:0 auto 0 0}
#${ROOT} .tk{display:flex;flex-wrap:wrap;align-items:center;gap:4px 12px;min-height:44px;margin-bottom:6px;padding:5px 12px;border:1px solid rgba(255,255,255,.08);background:#0e151c}#${ROOT} .tk:hover{border-color:rgba(0,217,255,.4)}#${ROOT} .tk.od{border-left:3px solid #ff6b6b;background:#1a1317}#${ROOT} .tk.kid{margin-left:28px}
#${ROOT} .cb{margin:-8px;padding:8px;border:0;background:none}#${ROOT} .cb:disabled{opacity:1}#${ROOT} .cb i{display:grid;place-items:center;width:20px;height:20px;border:1px solid #00D9FF;font-style:normal;font-size:13px;color:#000}#${ROOT} .cb.y i{background:#22e07a;border-color:#22e07a}
#${ROOT} .tt{flex:1;min-width:120px;overflow-wrap:anywhere;color:#fff}#${ROOT} .tt.dn{color:#aebdcc}#${ROOT} .due{font-size:12.5px;white-space:nowrap}#${ROOT} .asg{min-height:34px;max-width:150px;background:#0e151c;border:1px solid transparent;color:#aeb9c4;font:inherit;font-size:12.5px}#${ROOT} .asg:hover{border-color:rgba(0,217,255,.3)}#${ROOT} .del{min-height:30px;padding:0 6px;background:none;border:0;color:#aebdcc;font-size:12.5px}#${ROOT} .del:hover{color:#ff4d4d}
#${ROOT} .add{display:flex;flex-wrap:wrap;gap:8px;margin-top:8px}#${ROOT} .add .gr{flex:1;min-width:min(220px,100%)}#${ROOT} .add .all{width:100%}#${ROOT} form.add select{flex:1;min-width:130px;max-width:220px}#${ROOT} .tg{display:flex;flex-direction:column;gap:8px}
#${ROOT} .two{display:flex;flex-wrap:wrap;gap:20px;align-items:flex-start}#${ROOT} .tm{flex:1 1 270px;min-width:0}#${ROOT} .tm>.bt{margin-top:8px}#${ROOT} .rd{flex:1 1 250px;min-width:0;display:flex;flex-direction:column;gap:6px;padding:12px 14px;border:1px solid rgba(201,162,39,.5);overflow-wrap:anywhere}#${ROOT} .rd h3{margin:0;color:#e9c65a}#${ROOT} .rd button{min-height:38px;padding:0;background:none;border:0;color:#e9c65a;text-align:left}#${ROOT} .rd button:hover{text-decoration:underline}
#${ROOT} .mem{display:flex;align-items:center;gap:10px;padding:6px 0}#${ROOT} .mem>div{flex:1;min-width:0;color:#fff;overflow-wrap:anywhere}#${ROOT} .mem small{display:block}#${ROOT} .mem.own{flex-wrap:wrap}#${ROOT} .rs{min-height:34px;padding:0 6px;border:1px solid;background:var(--p);font:inherit;font-size:12.5px}#${ROOT} .rb{font-size:13px}
#${ROOT} .ivs{flex:1 0 100%!important}#${ROOT} .ivs .b{font-size:13px;letter-spacing:.5px;min-height:40px;padding:5px 12px}#${ROOT} .ivb{display:grid;grid-template-columns:repeat(3,1fr);gap:6px;margin-bottom:8px}#${ROOT} .ivb span{font-size:12px;color:#aebdcc}#${ROOT} .ivb i{display:block;height:5px;margin-bottom:4px;background:rgba(255,255,255,.1)}#${ROOT} .ivb .on{color:#fff}#${ROOT} .ivb .on i{background:#00D9FF}#${ROOT} .b.cy,.pj-ov .b.cy{border-color:#00D9FF;color:#00D9FF;background:rgba(0,217,255,.1)}
#${ROOT} .gal{display:grid;grid-template-columns:repeat(auto-fill,minmax(130px,1fr));gap:8px}#${ROOT} figure{position:relative;margin:0;aspect-ratio:16/10;overflow:hidden;border:1px solid rgba(0,217,255,.2)}#${ROOT} figure img{display:block;width:100%;height:100%;object-fit:cover}#${ROOT} figcaption{position:absolute;inset:auto 0 0;display:flex;align-items:center;justify-content:space-between;padding:0 6px;background:rgba(0,0,0,.75);font-size:12px}#${ROOT} figcaption button{min-height:30px;padding:0;background:none;border:0;color:#fff}#${ROOT} .cy{color:#00D9FF}
#${ROOT} .upl{position:relative;display:grid;place-items:center;aspect-ratio:16/10;border:2px dashed rgba(0,217,255,.4);color:#00D9FF;font-size:13px;text-align:center;cursor:pointer}
#${ROOT} .cm{display:flex;gap:10px;margin-bottom:10px}#${ROOT} .cb2{flex:1;min-width:0;padding:8px 12px;border:1px solid rgba(255,255,255,.08);background:#0e151c;overflow-wrap:anywhere}#${ROOT} .ct{display:flex;align-items:baseline;gap:8px}#${ROOT} .ct b{font-weight:400;color:#00D9FF}#${ROOT} .ct small{flex:1}
#${ROOT} .fd{display:flex;gap:8px;padding:6px 0;border-bottom:1px solid rgba(255,255,255,.05);font-size:13px;color:#aeb9c4}#${ROOT} .fd i{width:20px;font-style:normal;text-align:center}#${ROOT} .fd span{flex:1;min-width:0;overflow-wrap:anywhere}#${ROOT} .fd small{white-space:nowrap}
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
  root.innerHTML = '<div class="empty">LOADING…</div>';
  bind();
});
