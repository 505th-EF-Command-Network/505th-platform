/**
 * WORKSPACE → ROADMAP (approved mock 2026-12-27) — website Terminal. Same data + rules as the Hub (lib/roadmap/core.ts).
 * The Roadmap picture (made on the server, one for everyone and one for Patreon), the points per quarter, and an editor (name, stage,
 * target, pictures, bullet points, linked project). A linked project fills stage, date and percent by itself.
 * Supporters have no page: they see what Cortana posts in #patreon-net. Only Commander + Developer reveal points and send updates.
 */
import { addCss, ask, esc, mountPanel, notify, onReady, uploadImage } from "./_common.js";

const API = "/api/terminal/roadmap?v2", ROOT = "roadV1";
const STAGE = { done: ["Finished", "#22e07a"], now: ["Working on now", "#00d9ff"], next: ["Next", "#f59e0b"], later: ["Future", "#9fb0c0"] };
const LIST = { staff: ["Staff only", "#aeb9c4", "Only staff with Roadmap access."], surprise: ["Surprise", "#f0d070", "Staff see it. Everybody else waits for the reveal."], sup: ["Patreon only", "#ff9d8a", "Goes in #patreon-net and the Patreon picture. The public picture only says CLASSIFIED."], all: ["Everyone", "#7ee2a0", "In both pictures, and in #patreon-net."] };
/** Only Commander + Developer show a point to supporters or everyone. */
const locked = (k, now) => !D.boss && k !== now && (k === "all" || (k === "sup" && now !== "all"));
const PICK = ["title", "when", "stage", "list", "bullets", "images", "proj", "tease", "reveal"];
const ORDER = ["now", "next", "later", "done"];
const HELLO = "Here is what we are building for the 505th. Thank you for your support!";
let gone = false, want = "", sMsg = HELLO, sNote = ""; // the messages stay if you leave the page before sending
let D = null, root = null, sel = "", E = null, base = "", ver = "", busy = false, run = 0, error = "", bullet = "", S = null, sRun = 0, sT = null;

// year: null = the one the server picks · tab: quarter 1-4, 0 = no date or another year, null = the first with points · name = the new point · seek = go to the quarter of this point
let year = null, tab = null, name = "", seek = "", kind = "public", pic = "busy", pRun = 0, pT = null, pKey = "";
const pics = new Map(); // "public-2027" → { hash, png, alt }
const Y = () => year ?? D.year, tabOf = (p) => (p.q.startsWith(`${Y()}-`) ? +p.q.slice(-1) : 0), T = () => tab ?? ([1, 2, 3, 4].find((q) => D.points.some((p) => tabOf(p) === q)) || 1);

const draftOf = (p) => JSON.parse(JSON.stringify(Object.fromEntries(PICK.map((k) => [k, p[k]]))));
/** gone = someone deleted this point while I was writing: my text counts as unsaved until I save it or throw it away. */
const dirty = () => !!E && (gone || JSON.stringify(E) !== base);
const cur = () => D?.points.find((p) => p.id === sel);
const shown = () => !document.getElementById("panel-roadmap")?.classList.contains("hidden");
async function api(body) {
  const r = await fetch(API, { cache: "no-store", ...(body ? { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) } : {}) });
  const b = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(b.error || `Error ${r.status}`);
  return b;
}
function show(p) { gone = false; if (p?.id !== sel) bullet = ""; /* same point refreshed: a half-written bullet point stays */ sel = p?.id || ""; E = p ? draftOf(p) : null; base = JSON.stringify(E); ver = p?.version || ""; }
/** soft = open that point only if nobody is typing here now. */
async function load(open, soft) {
  if (open && soft) want = open; // a refresh in between must not cancel it
  const n = ++run;
  try {
    const d = await api();
    if (n !== run) return;
    if (S && JSON.stringify(D) !== JSON.stringify(d)) { D = d; preview(); } // a point changed → new preview
    D = d; error = "";
    if (!open && want) { open = want; soft = true; }
    want = "";
    if (soft && (dirty() || bullet.trim())) open = undefined;
    if (!open && E && !cur() && (dirty() || bullet.trim())) gone = true;
    if (gone && bullet.trim()) { E.bullets.push({ text: bullet.trim(), done: false }); bullet = ""; } // point deleted by someone: the half-written bullet joins the text that can be saved
    const to = D.points.find((p) => p.id === seek);
    if (to) { seek = ""; if (to.q) year = +to.q.slice(0, 4); tab = to.q ? +to.q.slice(-1) : 0; }
    if (open || !dirty()) show(D.points.find((p) => p.id === (open || sel)) || D.points.find((p) => p.stage === "now") || D.points[0]);
  } catch (e) { if (n !== run) return; error = e.message; }
  picture();
  draw();
}
/** open = which point to show after it worked. keep = it was a save: what I typed in the meantime stays. */
async function act(body, open, keep) {
  const at = sel, before = JSON.stringify(E);
  busy = true; draw();
  let r;
  try { r = await api(body); } catch (e) { busy = false; notify(e.message, 1); await load(); return false; } // get the newest version, my text stays
  notify((r.warn ? "⚠ " : "✓ ") + (r.msg || "Saved"), r.warn); busy = false;
  if (keep && sel === at && r.saved && r.version) {
    // Go on from exactly the version I saved. If someone else saves after me, my next save tells me.
    const mine = JSON.stringify(E) === before ? null : { ...E, ...keep }, b = bullet;
    show({ id: at, version: r.version, ...draftOf({ ...JSON.parse(before), ...r.saved }) });
    if (mine) E = mine;
    bullet = b;
  }
  await load(typeof open === "function" ? open(r.id) : open, body.action === "create" && !body.from); // without a point to open, unsaved text always stays
  return true;
}
const leave = async () => (!dirty() && !bullet.trim()) || (await ask({ kind: "warn", title: "LEAVE WITHOUT SAVING?", body: "Your changes to this point are not saved.", go: "LEAVE" }));
const save = (x = {}) => act({ action: "save", id: sel, version: ver, ...E, ...x }, undefined, x);

const opt = (list, v) => list.map(([k, l]) => `<option value="${esc(k)}"${k === v ? " selected" : ""}>${esc(l)}</option>`).join("");
/** Ask for the picture. The server only draws it again when something in it changed. */
function picture(again) {
  if (!D || !shown()) return;
  const k = `${kind}-${Y()}`, key = JSON.stringify([k, D.today, D.points.map((x) => [x.version, x.rev, x.off])]);
  if (key === pKey && !again) return;
  pKey = key; pic = "busy"; clearTimeout(pT);
  const n = ++pRun, y = Y(), kd = kind;
  pT = setTimeout(async () => {
    let e = "", r = {};
    try { r = await api({ action: "picture", kind: kd, year: y, have: pics.get(k)?.hash }); } catch (x) { e = x.message; }
    if (n !== pRun) return; // an old answer must not put a hidden point back
    if (r.png) pics.set(k, { hash: r.hash, png: r.png, alt: r.alt });
    pic = e;
    const el = root.querySelector(".pi"); // only this part, so an open menu or a click below stays
    if (el && !el.contains(document.activeElement)) el.outerHTML = pictureHtml(); else draw();
  }, 300);
}
function pictureHtml() {
  const y = Y(), now = pics.get(`${kind}-${y}`), n = (l) => D.points.filter((x) => x.list === l && !x.off && (l === "surprise" ? x.tease : l !== "all" || x.q.startsWith(`${y}-`))).length, none = D.points.filter((x) => !x.off && x.list === "all" && !x.q).length;
  const years = [...new Set([D.year - 1, D.year, D.year + 1, y, ...D.points.map((p) => +p.q.slice(0, 4)).filter(Boolean)])].sort();
  return `<section class="pi" aria-label="Roadmap picture"><div class="vw"><div class="vw" style="margin:0" role="group" aria-label="Which picture">${[["public", "For everyone"], ["patreon", "For Patreon"]].map(([k, l]) => `<button class="bt ${kind === k ? "on" : ""}" aria-pressed="${kind === k}" data-x="kind" data-k="${k}">${l}</button>`).join("")}</div>
    <label class="ln1">Year<select data-p="year">${opt(years.map((v) => [String(v), v]), String(y))}</select></label><button class="bt cy" style="margin-left:auto" data-x="save-pic" ${now && !pic ? "" : "disabled"}>Download picture</button></div>
  <div class="im" aria-busy="${pic === "busy"}">${now ? `<img src="data:image/png;base64,${now.png}" class="${pic ? "old" : ""}" alt="${esc(now.alt || "")}">` : ""}${pic ? `<div class="wt" role="status"><span>${pic === "busy" ? "Making the picture…" : `⚠ ${esc(pic)} <button class="lk" data-x="pic-again">Try again</button>`}</span></div>` : ""}</div>
  <p class="nt">${kind === "public" ? `Everyone sees ${n("all")} point${n("all") === 1 ? "" : "s"} in ${y}. ${n("sup")} Patreon only and ${n("surprise")} surprise${n("surprise") === 1 ? "" : "s"} stay CLASSIFIED.` : `Supporters also see the names of ${n("sup")} Patreon only point${n("sup") === 1 ? "" : "s"}. Surprises stay secret.`} Staff only is never in a picture.${none ? ` ${none} for everyone ha${none === 1 ? "s" : "ve"} no quarter, so ${none === 1 ? "it is" : "they are"} not in the picture.` : ""}</p></section>`;
}
function rowsHtml() {
  const y = Y(), t = T(), L = D.points.filter((p) => tabOf(p) === t), dis = busy ? "disabled" : "", stages = Object.entries(STAGE).map(([k, v]) => [k, v[0]]);
  const row = (p) => { const m = tabOf(p), on = p.id === sel, i = esc(p.id);
    return `<div class="pr ${on ? "on" : ""}"><button class="nm" data-x="pick" data-k="${i}" aria-expanded="${on}"><b>${esc(p.title)}</b><small>${esc(p.off ? (p.byProj ? "Project cancelled, not in the picture" : "Not in the picture now") : [p.proj ? `Project: ${p.projName}` : "No project", p.pct !== null ? `${p.pct}%` : "", !m && p.when ? p.when : ""].filter(Boolean).join(" · "))}</small></button>
      ${p.byProj === 2 ? `<span class="ln1">When<span class="wt2">${esc(p.when)}</span></span>` : `<label class="ln1">When<select data-q="when" data-k="${i}" aria-label="Quarter of ${esc(p.title)}" ${dis}>${opt([...(!m && p.when ? [[p.when, p.when]] : []), ["", "No date"], ...[1, 2, 3, 4].map((q) => [`Q${q} ${y}`, `Q${q} ${y}`])], m ? `Q${m} ${y}` : p.when)}</select></label>`}
      ${p.byProj ? `<span class="ln1">Stage<span style="color:${STAGE[p.stage][1]}">${STAGE[p.stage][0]}</span></span>` : `<label class="ln1">Stage<select data-q="stage" data-k="${i}" aria-label="Stage of ${esc(p.title)}" ${dis}>${opt(stages, p.stage)}</select></label>`}
      <label class="ln1">Show<select data-q="list" data-k="${i}" aria-label="Who sees ${esc(p.title)}" style="color:${LIST[p.list][1]}" ${dis}>${Object.entries(LIST).map(([k, v]) => `<option value="${k}" style="color:#fff" ${k === p.list ? "selected" : ""} ${locked(k, p.list) ? "disabled" : ""}>${v[0]}</option>`).join("")}</select></label>
      ${p.canDelete ? `<button class="bt rd" data-x="del" data-k="${i}" aria-label="Delete ${esc(p.title)}" ${dis}>Delete</button>` : ""}</div>`; };
  return `<section class="ps" aria-label="Points in ${y}"><div class="vw" role="group" aria-label="Quarter"><h2>Points in ${y}</h2>${[1, 2, 3, 4, 0].map((q) => { const n = D.points.filter((p) => tabOf(p) === q).length; return `<button class="bt ${t === q ? "on" : ""}" aria-pressed="${t === q}" data-x="tab" data-k="${q}">${q ? `Q${q}` : "No date or another year"}${n ? ` (${n})` : ""}</button>`; }).join("")}</div>
    ${L.map(row).join("") || `<p class="no">${D.points.length ? (t ? `No points in Q${t} ${y}.` : "Every point has a date in this year.") : "No points yet. Add one here, or switch on Roadmap in a project."}</p>`}
    <form class="ab"><input data-p="name" aria-label="New point" maxlength="80" placeholder="${t ? `Add a point to Q${t} ${y} (starts on Staff only)` : "Add a point without a date (starts on Staff only)"}" value="${esc(name)}"><button class="bt cy" data-x="add" ${dis}>＋ Add point</button></form></section>`;
}
function editHtml() {
  const c = cur();
  if (!c && E && dirty()) return `<div class="gone" role="alert"><b class="am">Someone deleted “${esc(E.title)}” while you were writing.</b><div>${E.bullets.map((b) => "• " + esc(b.text)).join("<br>")}</div><button class="bt cy" data-x="rescue" ${busy ? "disabled" : ""}>Save my text as a new point</button> <button class="bt" data-x="drop">Throw it away</button></div>`;
  if (!c || !E) return "";
  const auto = E.proj === c.proj ? c.byProj : 0, dy = dirty(), dis = busy ? "disabled" : "", own = c.proj && !D.projects.some((x) => x.id === c.proj) ? [[c.proj, c.projName]] : [];
  return `<div class="co"><section class="bx ed" aria-label="Point">
    <div class="rw"><label style="flex:3 1 240px">Name<input data-f="title" maxlength="80" value="${esc(E.title)}"></label><label style="flex:1 1 140px">Stage${auto ? ", from the project" : ""}<select data-f="stage" ${auto ? "disabled" : ""}>${opt(Object.entries(STAGE).map(([k, v]) => [k, v[0]]), E.stage)}</select></label><label style="flex:1 1 110px">Target${auto === 2 ? ", from the project" : ""}<input data-f="when" ${auto === 2 ? "disabled" : ""} maxlength="24" placeholder="Mar 2027, Q2 2027…" value="${esc(E.when)}"></label></div>
    <div class="pl">Place in this stage <button class="bt" data-x="move" data-k="earlier" data-clean ${dis || (dy ? "disabled" : "")}>← Earlier</button><button class="bt" data-x="move" data-k="later" data-clean ${dis || (dy ? "disabled" : "")}>Later →</button></div>
    <div class="gp"><h2>Pictures</h2><div class="pc" data-drop>${E.images.map((u, i) => `<figure><img src="${esc(u)}" alt="Picture ${i + 1} of ${esc(E.title)}"><figcaption>${i === 0 ? '<span class="cy">Cover</span>' : `<button data-x="cover" data-k="${i}">Make cover</button>`}<button class="rd" data-x="unpic" data-k="${i}" aria-label="Remove picture ${i + 1}">Remove</button></figcaption></figure>`).join("")}
      ${E.images.length < 6 ? `<label class="up">${busy ? "Please wait…" : "＋ Upload or drop"}<input type="file" class="sr" data-f="file" accept="image/png,image/jpeg,image/webp" multiple ${dis}></label>` : ""}</div><small>PNG, JPG or WebP, up to 10 MB each. The cover goes in the Discord post when supporters may see the point.</small></div>
    <div class="gp"><h2>What is in it</h2>${E.bullets.map((b, i) => `<div class="bl"><label><input type="checkbox" data-f="done" data-k="${i}" ${b.done ? "checked" : ""}><span>${esc(b.text)}</span></label><button data-x="unbul" data-k="${i}" aria-label="Remove ${esc(b.text)}">✕</button></div>`).join("")}
      ${E.bullets.length < 20 ? `<div class="ab"><input data-f="bullet" aria-label="New bullet point" placeholder="Add a bullet point" maxlength="160" value="${esc(bullet)}"><button class="bt cy" data-x="addbul">Add</button></div>` : ""}</div>
    <label>Linked project, fills stage, date and progress by itself${c.pct !== null && E.proj === c.proj ? ` (${c.pct}% done)` : ""}<select data-f="proj">${opt([["", "No project"], ...own, ...D.projects.map((x) => [x.id, x.title])], E.proj)}</select></label>
    <div class="ft"><button class="bt cy" data-x="save" data-dirty ${dis || (dy ? "" : "disabled")}>Save</button><button class="bt" data-x="undo" data-dirty ${dis || (dy ? "" : "disabled")}>Undo changes</button><span role="status" class="st ${dy ? "am" : ""}">${dy ? "Not saved yet" : c.updatedBy ? "Saved by " + esc(c.updatedBy) : "Saved"}</span></div></section>
  <section class="bx li" aria-label="Which list is it on"><h2>Which list is it on?</h2><fieldset><legend>New points start on Staff only, so nothing leaks by mistake.</legend>${Object.entries(LIST).map(([k, [n, col, info]]) => { const off = locked(k, c.list); return `<label class="${E.list === k ? "on" : ""}${off ? " off" : ""}"><input type="radio" name="road-list" data-f="list" value="${k}" ${E.list === k ? "checked" : ""} ${off ? "disabled" : ""}><span><b style="color:${col}">${n}</b>${info}${off ? " Only Commander and Developer can pick this." : ""}</span></label>`; }).join("")}</fieldset>
    ${E.list === "surprise" ? `<div class="su"><label>Until the reveal, others see<select data-f="tease">${opt([["yes", "A CLASSIFIED line, no name or picture"], ["no", "Nothing at all"]], E.tease ? "yes" : "no")}</select></label><label>Reveal date (empty = we reveal it ourselves)<input type="date" data-f="reveal" value="${esc(E.reveal)}" ${D.boss ? "" : "disabled"}></label><p>It moves to Patreon only automatically on this date (Pacific time). Nothing is posted: Commander and Developer get an alert to send the update.</p>${D.boss ? `<button class="bt go" data-x="reveal" ${dis}>Reveal now</button>` : ""}</div>` : ""}
    ${D.boss ? "" : "<p>Only Commander and Developer can show points to others and send updates.</p>"}</section></div>`;
}
// ── Send update ──
const un = (s) => esc(s.replace(/\\([\\*_~`|>#[\]])/g, "$1").replace(/\u200b/g, ""));
const desc = (t) => t.split("\n").map((l) => { const u = /^__(.+)__$/.exec(l); return `<div>${u ? `<u>${un(u[1])}</u>` : l.split(/((?<!\\)\*\*.+?(?<!\\)\*\*)/).map((s) => (/^\*\*.+\*\*$/.test(s) ? `<b>${un(s.slice(2, -2))}</b>` : un(s))).join("")}</div>`; }).join("");
const picOf = (h) => Object.values(S?.pics || {}).find((x) => x.hash === h);
const card = (e, ping) => `<div class="dc"><b>Cortana</b> <span class="app">APP</span>${ping ? '<div class="pg">@Office of Naval Intelligence</div>' : ""}<div class="em"><b class="t">${esc(e.title)}</b>${e.description ? `<div class="ds">${desc(e.description)}</div>` : ""}${e.pic ? (picOf(e.pic) ? `<img src="data:image/png;base64,${picOf(e.pic).png}" alt="${esc(picOf(e.pic).alt)}" style="max-height:none">` : '<div class="mk">Making the picture…</div>') : ""}${e.image ? `<img src="${esc(e.image)}" alt="Cover of the first point that has one">` : ""}</div></div>`;
/** Work that was finished before this quarter is not news. */
const news = (x) => x.post !== "sent" && !(x.stage === "done" && x.q && x.q < `${D.today.slice(0, 4)}-${Math.ceil(+D.today.slice(5, 7) / 3)}`);
const sup = () => D.points.filter((x) => !x.off && (x.list === "sup" || x.list === "all")).sort((a, b) => ORDER.indexOf(a.stage) - ORDER.indexOf(b.stage));
const body = () => ({ ids: S.ids.filter((i) => sup().some((x) => x.id === i)), message: S.msg, note: S.note, post: S.post, ping: S.ping, pin: S.pin, pic: S.pic, pub: S.pub });
function openSend() {
  S = { ids: sup().filter(news).map((x) => x.id), msg: sMsg, note: sNote || `Here is our development roadmap for ${D.year}.`, post: true, ping: true, pin: true, pic: true, pub: false, pics: {}, fail: "", pv: null, err: "", armed: false };
  preview(); draw(); root.querySelector(".sh")?.focus();
}
/** The preview comes from the server: it is exactly what Cortana posts. */
function preview() {
  const n = ++sRun, s = S;
  s.pv = null; s.armed = false; clearTimeout(sT);
  sT = setTimeout(async () => {
    try { const r = await api({ action: "preview", ...body() }); if (n !== sRun || S !== s) return; s.pv = r; s.err = ""; } catch (e) { if (n !== sRun || S !== s) return; s.err = e.message; }
    draw();
    sendPics(s, n);
  }, 350);
}
/** The pictures of this preview. */
async function sendPics(s, n) {
  for (const [k, h] of [["patreon", s.pv?.update?.pic ?? s.pv?.pinned?.pic], ["public", s.pv?.pub?.pic]]) {
    if (!h || s.pics[k]?.hash === h) continue;
    let e = "The roadmap changed. Make a new preview.";
    try { const r = await api({ action: "picture", kind: k, year: D.year }); if (r.hash === h) { s.pics[k] = r; e = ""; } } catch (x) { e = x.message; }
    if (S !== s || n !== sRun) return;
    if (e) s.err = e;
    draw();
  }
}
function sendHtml() {
  const L = sup(), ids = body().ids, h = [D.points.filter((x) => x.list === "surprise").length, D.points.filter((x) => x.list === "staff").length];
  const why = !S.post && !S.pin && !S.pub ? "Pick where to send it" : S.post && !ids.length ? "Pick at least one point" : (S.post || S.pin) && !L.length ? "No points for supporters yet" : "";
  const wait = [S.pv?.update?.pic, S.pv?.pinned?.pic, S.pv?.pub?.pic].some((h) => h && !picOf(h)); // you see the picture before you can send it
  const ck = (k, l, off, hot) => `<label class="ck${off ? " off" : ""}${hot ? " hot" : ""}"><input type="checkbox" data-s="${k}" ${S[k] && !off ? "checked" : ""} ${off ? "disabled" : ""}>${l}</label>`;
  return `<button class="lk" data-x="back" ${busy ? "disabled" : ""}>← Back to roadmap</button><div class="h1 sh" role="heading" aria-level="1" tabindex="-1" style="border:0;outline:0">SEND ROADMAP UPDATE</div><p class="nt" style="font-size:14px;color:#c6d0da">Opening this page sends nothing. Check the Discord post here first. To send it, press the Send button at the bottom two times.</p><div class="co"><section class="sl" aria-label="Update" ${busy ? "inert" : ""}><h3>Points to include</h3>
    ${L.map((x) => `<label class="ck pt"><input type="checkbox" data-s="pt" data-k="${esc(x.id)}" ${ids.includes(x.id) ? "checked" : ""}><span>${esc(x.title)}${x.pct !== null && x.stage !== "done" ? `: ${x.pct}% done` : ""}</span><small>${x.post === "sent" ? "Already sent" : x.post === "changed" ? "Changed" : "New"}</small></label>`).join("") || '<p class="no">No point is for supporters yet.</p>'}
    ${h[0] + h[1] ? `<p class="hd">${h[0] + h[1]} can't be picked: ${h[0]} Surprise, ${h[1]} Staff only. Their names never go in a post.</p>` : ""}
    <label class="ms">Message for supporters<textarea rows="3" maxlength="1500" data-s="msg" ${S.post ? "" : "disabled"}>${esc(S.msg)}</textarea></label><h3>Send to #patreon-net</h3>
    ${ck("post", "New post")}${ck("ping", "Ping all supporters (@Office of Naval Intelligence)", !S.post, 1)}${ck("pin", "Update the pinned roadmap post")}${ck("pic", `Show the Patreon picture in ${S.post && S.pin ? "both" : "it"}`, !S.post && !S.pin)}
    <div class="an"><h3>Send to #announcements</h3>${ck("pub", "Post the public picture (everyone sees it, no ping)")}${S.pub ? `<label class="ms" style="font-size:14px">Message for everyone<textarea rows="2" maxlength="1000" data-s="note">${esc(S.note)}</textarea></label>` : ""}</div>
    ${S.fail && S.fail !== S.err ? `<p class="er" role="alert">⚠ ${esc(S.fail)}</p>` : ""}${S.err ? `<p class="er" role="alert">⚠ ${esc(S.err)} <button class="lk" data-x="again">New preview</button></p>` : ""}
    <button class="bt go big" data-x="send" ${busy || !S.pv || wait || why ? "disabled" : ""}>${busy ? "Sending…" : why || (!S.pv ? (S.err ? "Preview unavailable" : "Making the preview…") : wait ? (S.err ? "Picture unavailable" : "Making the picture…") : S.armed ? `Press again to send to ${[S.post || S.pin ? `#patreon-net${S.post && S.ping ? " with ping" : ""}` : "", S.pub ? "#announcements" : ""].filter(Boolean).join(" + ")}` : "Send update")}</button></section>
  <section class="sr2" aria-label="Discord preview"><h3>Discord preview</h3>${S.post && S.pv?.update ? "<small>#patreon-net, new post</small>" + card(S.pv.update, S.ping) : ""}${S.pin && S.pv?.pinned ? "<small>#patreon-net, pinned post with the whole roadmap (no ping)</small>" + card(S.pv.pinned) : ""}${S.pub && S.pv?.pub ? "<small>#announcements (no ping)</small>" + card(S.pv.pub) : ""}${S.pv ? "" : `<div class="dc">${S.err ? "Preview unavailable" : "Making the preview…"}</div>`}</section></div>`;
}
async function send() {
  const s = S;
  if (!s.armed) { s.armed = true; return draw(); }
  busy = true; s.fail = ""; draw();
  try {
    const r = await api({ action: "send", ...body(), hash: s.pv.hash });
    notify((r.warn ? "⚠ " : "✓ ") + r.msg, r.warn);
    if (r.failed) { s.fail = r.msg; s.armed = false; if (r.sent?.includes("sup")) s.post = s.pin = false; if (r.sent?.includes("pub")) s.pub = false; } else { S = null; sMsg = HELLO; sNote = ""; } // one part failed: stay here with only that part ticked
  } catch (e) { s.fail = e.message; s.armed = false; notify(e.message, 1); }
  busy = false;
  await load();
  if (S === s) { preview(); draw(); root.querySelector(".sh")?.focus(); } else root.querySelector('[data-x="opensend"]')?.focus();
}

const keyOf = (f) => [f.dataset.x || "", f.dataset.f || "", f.dataset.s || "", f.dataset.p || "", f.dataset.q || "", f.dataset.k || "", f.name ? f.value : ""].join("|");
function draw() {
  if (!root) return;
  if (!D) { root.innerHTML = `<div class="empty">${error ? `⚠ ${esc(error)}<br><br><button class="bt" data-x="retry">Try again</button>` : "LOADING…"}</div>`; return; }
  // Keep the keyboard (and the text cursor) where it was.
  const f = document.activeElement, k = root.contains(f) && f !== root ? keyOf(f) : null, at = k && "selectionStart" in f ? [f.selectionStart, f.selectionEnd] : null;
  root.innerHTML = S ? sendHtml() : `<div class="tp"><div class="h1">ROADMAP</div>${D.boss ? '<button class="bt gd" data-x="opensend">Preview and send →</button>' : ""}</div>${error ? `<p class="er" role="alert">⚠ ${esc(error)}</p>` : ""}${pictureHtml()}${rowsHtml()}${editHtml()}`;
  if (k) { const el = [...root.querySelectorAll("button,input,select,textarea")].find((b) => keyOf(b) === k); if (el) { el.focus({ preventScroll: true }); if (at && at[0] !== null) try { el.setSelectionRange(at[0], at[1]); } catch { /* not a text box */ } } }
}
/** While typing only the small parts change, so the text box is never replaced. */
function mark() {
  const dy = dirty(), st = root.querySelector(".st");
  root.querySelectorAll("[data-dirty]").forEach((b) => (b.disabled = busy || !dy)); root.querySelectorAll("[data-clean]").forEach((b) => (b.disabled = busy || dy));
  if (st) { st.textContent = dy ? "Not saved yet" : "Saved"; st.classList.toggle("am", dy); }
}
async function upload(files) {
  const at = sel, room = 6 - (E?.images.length ?? 0);
  if (files.length > room) notify(`A point can have 6 pictures. ${room ? `Only the first ${room} of these ${files.length} are added.` : "Remove one first."}`, 1);
  for (const f of files.slice(0, Math.max(0, room))) {
    if (!/^image\/(png|jpeg|webp)$/.test(f.type) || f.size > 10e6) { notify(`${f.name}: PNG, JPG or WebP, up to 10 MB`, 1); continue; }
    busy = true; draw();
    let u = "";
    try { u = (await uploadImage(f, "505th_roadmap")).secure_url; } catch (e) { notify(e.message, 1); }
    busy = false;
    if (u && sel === at && E && E.images.length < 6) E.images.push(u);
    draw();
  }
}
const addBullet = () => { if (!bullet.trim() || !E) return; E.bullets.push({ text: bullet.trim(), done: false }); bullet = ""; draw(); root.querySelector('[data-f="bullet"]')?.focus(); };
async function click(ev) {
  const b = ev.target.closest("[data-x]"); if (!b || b.disabled) return;
  const { x, k } = b.dataset;
  if (x === "retry") return load();
  if (x === "kind") { kind = k; picture(); return draw(); }
  if (x === "tab") { tab = +k; return draw(); }
  if (x === "pic-again") { picture(true); return draw(); }
  if (x === "save-pic") { const a = document.createElement("a"); a.href = root.querySelector(".im img").src; a.download = `505th_Roadmap_${Y()}${kind === "patreon" ? "_Patreon" : ""}.png`; a.click(); return; }
  if (x === "pick") { if (k !== sel && (await leave())) { want = ""; show(D.points.find((p) => p.id === k)); draw(); } return; }
  if (x === "cover") { E.images.unshift(...E.images.splice(+k, 1)); return draw(); }
  if (x === "unpic") { E.images.splice(+k, 1); return draw(); }
  if (x === "unbul") { E.bullets.splice(+k, 1); return draw(); }
  if (x === "addbul") return addBullet();
  if (x === "drop") { show(D.points[0]); return draw(); }
  if (x === "undo") { show(cur()); return draw(); }
  if (x === "back") { S = null; draw(); return root.querySelector('[data-x="opensend"]')?.focus(); }
  if (x === "again") { S.err = ""; preview(); return draw(); }
  if (busy) return;
  if (x === "rescue") return act({ action: "create", title: E.title.trim() || "Recovered point", from: { ...E, title: E.title.trim() || "Recovered point" } }, (id) => id);
  if (x === "add") {
    ev.preventDefault();
    const title = name.trim(), t = T();
    if (title && (await leave()) && (await act({ action: "create", title, from: { title, when: t ? `Q${t} ${Y()}` : "", stage: "next", list: "staff", bullets: [], images: [], proj: "" } }, (id) => id))) { name = ""; draw(); }
    return;
  }
  if (x === "opensend") { if (await leave()) { show(cur()); openSend(); } return; }
  if (x === "save") return save();
  if (x === "move") return act({ action: "move", id: sel, dir: k });
  if (x === "send") return send();
  if (x === "reveal") { if (await ask({ kind: "warn", title: "REVEAL THIS POINT?", body: "It moves to Patreon only. Supporters see it when you send the next update.", go: "REVEAL" })) save({ list: "sup", reveal: "" }); return; }
  if (x === "del") { const p = D.points.find((y) => y.id === k); if (p && (await ask({ kind: "danger", title: "DELETE THIS POINT?", body: `It goes from the roadmap with its pictures.${p.proj ? " The project stays." : ""} Posts already in Discord stay.`, item: p.title, go: "DELETE" }))) act({ action: "delete", id: p.id, version: p.version }, k === sel ? D.points.find((y) => y.id !== k)?.id : undefined); }
}
function input(ev) {
  const t = ev.target, f = t.dataset.f, s = t.dataset.s;
  if (t.dataset.p === "name") { name = t.value; return; }
  if (t.dataset.p === "year") { if (ev.type === "change") { year = +t.value; tab = null; picture(); draw(); } return; }
  if (t.dataset.q) { // one thing of a point in its row: saves at once, or joins the text you are writing in that point
    if (ev.type !== "change" || busy) return;
    const p = D.points.find((x) => x.id === t.dataset.k), x = { [t.dataset.q]: t.value };
    if (p.id === sel && dirty()) { Object.assign(E, x); return draw(); }
    return void act({ action: "save", id: p.id, version: p.version, ...draftOf(p), ...x });
  }
  if (s && S) {
    if (s === "msg" || s === "note") { if (ev.type !== "input") return; if (s === "msg") S.msg = sMsg = t.value; else S.note = sNote = t.value; preview(); const b = root.querySelector('[data-x="send"]'); if (b) { b.disabled = true; b.textContent = "Making the preview…"; } return; }
    if (ev.type !== "change") return;
    if (s === "pt") S.ids = t.checked ? [...S.ids, t.dataset.k] : S.ids.filter((i) => i !== t.dataset.k); else S[s] = t.checked;
    preview(); return draw();
  }
  if (!f || !E) return;
  if (f === "bullet") { bullet = t.value; return; }
  if (f === "file") { if (ev.type === "change") { const l = [...t.files]; t.value = ""; upload(l); } return; }
  if (f === "done") { if (ev.type === "change") { E.bullets[+t.dataset.k].done = t.checked; mark(); } return; }
  E[f] = f === "tease" ? t.value === "yes" : t.value;
  if (f === "list" && ev.type === "change") return draw();
  mark();
}

const CSS = `
#${ROOT}{font-size:14px}#${ROOT} .tp{display:flex;flex-wrap:wrap;gap:10px;align-items:center}#${ROOT} .tp .h1{border:0;padding:0;margin-right:auto}
#${ROOT} button{font:inherit;cursor:pointer}#${ROOT} button:disabled{opacity:.45;cursor:default}#${ROOT} :focus-visible,#${ROOT} .up:focus-within{outline:2px solid #f59e0b;outline-offset:2px}
#${ROOT} .bt{min-height:42px;padding:6px 16px;background:none;border:1px solid rgba(255,255,255,.2);color:#d6dde6;font-size:13.5px}#${ROOT} .bt.on{border-color:#00D9FF;background:rgba(0,217,255,.15);color:#fff}#${ROOT} .bt.cy{border-color:#00D9FF;background:rgba(0,217,255,.1);color:#00D9FF}#${ROOT} .bt.gd{border-color:#c9a227;background:rgba(201,162,39,.18);color:#f0d070}#${ROOT} .bt.rd{border-color:rgba(255,77,77,.6);color:#ff4d4d}#${ROOT} .bt.go{border-color:#c9a227;background:#c9a227;color:#171203;font-weight:700}#${ROOT} .bt.big{min-height:50px;font-size:17px;width:100%}
#${ROOT} .am{color:#f59e0b!important}#${ROOT} .cy{color:#00D9FF}#${ROOT} .rd{color:#ff4d4d}#${ROOT} .sr{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);opacity:0}
#${ROOT} .lk{background:none;border:0;padding:8px 0;color:#00D9FF;text-decoration:underline}#${ROOT} small{font-size:12.5px;color:#aebdcc}#${ROOT} p{margin:0;font-size:12.5px;line-height:1.6;color:#b9b39f}#${ROOT} .no{padding:18px;text-align:center;font-size:14px;color:#aebdcc}
#${ROOT} .vw{display:flex;flex-wrap:wrap;align-items:center;gap:8px;margin:14px 0 8px;color:#aebdcc}#${ROOT} .ln1{display:flex;align-items:center;gap:8px;min-height:44px;color:#aeb9c4;font-size:13px}#${ROOT} .ln1 select{margin:0}#${ROOT} .wt2{color:#fff}
#${ROOT} .im{position:relative;aspect-ratio:16/9;overflow:hidden;border:1px solid rgba(0,217,255,.35);background:#020a14}#${ROOT} .im img{display:block;width:100%;height:100%}#${ROOT} .im .old{opacity:.5}#${ROOT} .wt{position:absolute;inset:0;display:grid;place-items:center;color:#fff;font-size:15px}#${ROOT} .wt span{padding:8px 16px;border:1px solid rgba(0,217,255,.4);background:#04121f}#${ROOT} .nt{margin-top:8px;font-size:13px;color:#aebdcc}
#${ROOT} .ps{display:flex;flex-direction:column;gap:8px;margin-top:12px}#${ROOT} .ps h2{margin-right:8px;font-size:19px}#${ROOT} .ps .no{border:1px solid rgba(255,255,255,.1);background:var(--p);text-align:left;padding:12px 14px}#${ROOT} .pr{display:flex;flex-wrap:wrap;align-items:center;gap:8px 12px;padding:8px 14px;border:1px solid rgba(255,255,255,.1);background:#0e151c}#${ROOT} .pr.on{border-color:#00D9FF;background:rgba(0,217,255,.1)}#${ROOT} .pr .ln1{flex:1 1 150px}
#${ROOT} .nm{flex:2 1 220px;min-width:0;min-height:44px;padding:0;background:none;border:0;text-align:left;color:#fff}#${ROOT} .nm:hover b{text-decoration:underline}#${ROOT} .nm b{display:block;font-weight:600;font-size:16px;overflow-wrap:anywhere}#${ROOT} .nm small{color:#aeb9c4;font-size:13px}#${ROOT} .ps .ab input{flex:1;margin:0}
#${ROOT} .gone{margin-top:16px;padding:16px 20px;border:1px solid #f59e0b;background:var(--p);line-height:2;overflow-wrap:anywhere}#${ROOT} .co{display:flex;flex-wrap:wrap;gap:16px;align-items:flex-start;margin-top:16px}#${ROOT} .bx{min-width:0;display:flex;flex-direction:column;gap:16px;padding:16px 20px;border:1px solid rgba(0,217,255,.25);background:var(--p)}#${ROOT} .ed{flex:3 1 460px}#${ROOT} .li{flex:2 1 320px;border-color:rgba(201,162,39,.6);background:#12100a}
#${ROOT} h2{margin:0;font:700 17px Rajdhani,sans-serif;color:#00D9FF}#${ROOT} .li h2{font-size:19px;color:#f0d070}#${ROOT} h3{margin:6px 0 0;font-weight:400;font-size:16px;color:#fff}#${ROOT} .rw{display:flex;flex-wrap:wrap;gap:12px}#${ROOT} .bx label{color:#aebdcc;font-size:13px}
#${ROOT} input:not([type=checkbox]):not([type=radio]):not([type=file]),#${ROOT} select,#${ROOT} textarea{display:block;width:100%;min-height:44px;margin-top:4px;padding:8px 12px;background:#070a0f;border:1px solid rgba(0,217,255,.3);color:#fff;font:inherit;font-size:14px}#${ROOT} input:disabled,#${ROOT} textarea:disabled{opacity:.5}
#${ROOT} .pl{display:flex;flex-wrap:wrap;align-items:center;gap:8px;font-size:13px;color:#aebdcc}#${ROOT} .gp{display:flex;flex-direction:column;gap:8px}#${ROOT} .pc{display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:10px}#${ROOT} figure{position:relative;margin:0;aspect-ratio:16/10;overflow:hidden;border:1px solid rgba(0,217,255,.3);background:#10212c}#${ROOT} figure img{width:100%;height:100%;object-fit:cover}
#${ROOT} figcaption{position:absolute;inset:auto 0 0;display:flex;align-items:center;justify-content:space-between;padding:0 8px;background:rgba(0,0,0,.75);font-size:12px}#${ROOT} figcaption button{min-height:34px;background:none;border:0;color:#fff}#${ROOT} figcaption .rd{color:#ff4d4d}#${ROOT} .bx .up{position:relative;display:grid;place-items:center;aspect-ratio:16/10;border:2px dashed rgba(0,217,255,.5);color:#00D9FF;font-size:14px;cursor:pointer}
#${ROOT} .bl{display:flex;align-items:center;border:1px solid rgba(255,255,255,.08);background:#0e151c}#${ROOT} .bl label{flex:1;min-width:0;display:flex;align-items:center;gap:12px;min-height:44px;padding:6px 12px;color:#fff;font-size:14px;cursor:pointer;overflow-wrap:anywhere}#${ROOT} .bl button{min-height:44px;padding:0 14px;background:none;border:0;color:#aebdcc}#${ROOT} input[type=checkbox]{width:21px;height:21px;flex:none;margin:0;accent-color:#00D9FF}#${ROOT} .bl input{accent-color:#22e07a}#${ROOT} .ab{display:flex;gap:8px;align-items:flex-end}
#${ROOT} .ft{position:sticky;bottom:0;display:flex;flex-wrap:wrap;align-items:center;gap:10px;margin:0 -20px -16px;padding:12px 20px;border-top:1px solid rgba(0,217,255,.25);background:var(--p)}#${ROOT} .st{margin-right:auto;font-size:13px;color:#aebdcc}
#${ROOT} fieldset{margin:0;padding:0;border:0;display:flex;flex-direction:column;gap:8px}#${ROOT} legend{padding:0 0 8px;font-size:13px;color:#b9b39f}#${ROOT} fieldset label{display:flex;gap:12px;padding:10px 13px;border:1px solid rgba(255,255,255,.14);color:#c9c4b4;cursor:pointer}#${ROOT} fieldset label.on{border-color:#c9a227;background:rgba(201,162,39,.16)}#${ROOT} .off{opacity:.5}#${ROOT} fieldset b{display:block;font-weight:400;font-size:16px}#${ROOT} input[type=radio]{width:20px;height:20px;flex:none;margin:2px 0 0;accent-color:#c9a227}#${ROOT} .su{display:flex;flex-direction:column;gap:12px;padding-top:14px;border-top:1px solid rgba(201,162,39,.4)}
#${ROOT} .sl,#${ROOT} .sr2{flex:1 1 440px;min-width:0;display:flex;flex-direction:column;gap:8px}#${ROOT} .ck{display:flex;align-items:center;gap:12px;min-height:44px;color:#fff;cursor:pointer}#${ROOT} .ck.hot{padding:0 12px;border-left:3px solid #f59e0b;background:rgba(245,158,11,.1)}#${ROOT} .ck.pt{padding:6px 14px;border:1px solid rgba(255,255,255,.12);background:var(--p)}#${ROOT} .ck span{flex:1;min-width:0;overflow-wrap:anywhere}#${ROOT} .ms{font-size:16px;color:#fff}#${ROOT} .an{display:flex;flex-direction:column;gap:4px;padding:8px 14px;border:1px solid rgba(255,255,255,.12);background:var(--p)}#${ROOT} .mk{display:grid;place-items:center;aspect-ratio:16/9;border-radius:4px;background:#020a14;color:#fff}#${ROOT} .hd{padding:10px 14px;border:1px solid rgba(201,162,39,.6);background:#12100a;color:#f0d070;font-size:13.5px}#${ROOT} .er{margin:12px 0 0;padding:8px 12px;border-left:3px solid #ff4d4d;background:rgba(255,77,77,.1);color:#fff;font-size:13.5px}
#${ROOT} .dc{padding:18px 20px;background:#313338;color:#dbdee1;font:400 15px/1.45 'Segoe UI',system-ui,sans-serif}#${ROOT} .dc b{font-weight:600;color:#fff}#${ROOT} .app{padding:1px 5px;border-radius:3px;background:#4752c4;color:#fff;font-size:11px}#${ROOT} .pg{margin-top:4px;color:#c9cdfb}#${ROOT} .em{display:flex;flex-direction:column;gap:12px;margin-top:8px;padding:14px 16px;border:1px solid #1e1f22;border-left:4px solid #c9a227;border-radius:4px;background:#2b2d31}#${ROOT} .em .t{font-size:17px}#${ROOT} .ds div{min-height:1.4em;white-space:pre-wrap;overflow-wrap:anywhere}#${ROOT} .em img{width:100%;max-height:420px;object-fit:contain;border-radius:4px}
`;
// Opened from its project: show that point (asks first if you have unsaved text).
window.addEventListener("ws:open", async (e) => {
  if (e.detail?.kind !== "point" || !root) return;
  if (e.detail.id === sel && !S) return;
  if (!(await leave())) return;
  S = null; bullet = ""; seek = e.detail.id; show(cur());
  await load(e.detail.id, true); // soft: text typed while it loads stays
});
onReady(() => {
  root = mountPanel("panel-roadmap", ROOT, () => load());
  if (!root) return;
  addCss(ROOT, CSS);
  root.addEventListener("click", click);
  root.addEventListener("input", input);
  root.addEventListener("change", input);
  root.addEventListener("submit", (e) => e.preventDefault());
  root.addEventListener("keydown", (e) => { if (e.key === "Enter" && e.target.dataset?.f === "bullet") { e.preventDefault(); addBullet(); } });
  root.addEventListener("dragover", (e) => { if (e.target.closest("[data-drop]")) e.preventDefault(); });
  root.addEventListener("drop", (e) => { if (e.target.closest("[data-drop]")) { e.preventDefault(); if (!busy) upload([...e.dataTransfer.files]); } });
  let t = null;
  window.addEventListener("terminal-live", (e) => { if (e.detail === "roadmap" || e.detail === "projects_v2") { clearTimeout(t); t = setTimeout(() => { if (shown() && !busy) load(); }, 500); } });
  addEventListener("beforeunload", (e) => { if (dirty() || bullet.trim()) e.preventDefault(); });
  draw();
});
