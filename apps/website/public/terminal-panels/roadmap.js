/**
 * WORKSPACE → ROADMAP (approved mock 2026-12-22) — website Terminal. Same data + rules as the Hub (lib/roadmap/core.ts).
 * Route of points, editor (name, stage, target, pictures, bullet points, linked project), which list a point is on.
 * Supporters have no page: they see what Cortana posts in #patreon-net. Only Commander + Developer reveal points and send updates.
 */
import { addCss, ask, esc, mountPanel, notify, onReady, uploadImage } from "./_common.js";

const API = "/api/terminal/roadmap", ROOT = "roadV1";
const STAGE = { done: ["Finished", "#22e07a"], now: ["Working on now", "#00d9ff"], next: ["Next", "#f59e0b"], later: ["Future", "#9fb0c0"] };
const LIST = { staff: ["Staff only", "#aeb9c4", "Only staff with Roadmap access."], surprise: ["Surprise", "#f0d070", "Staff see it. Supporters wait for the reveal."], sup: ["Supporters", "#ff9d8a", "Goes in #patreon-net updates. Patreon supporters see it there."] };
const PICK = ["title", "when", "stage", "list", "bullets", "images", "proj", "tease", "reveal"];
const ORDER = ["now", "next", "later", "done"];
const HELLO = "Here is what we are building for the 505th. Thank you for your support!";
let gone = false, want = "", sMsg = HELLO; // the message stays if you leave the page before sending
let D = null, root = null, sel = "", E = null, base = "", ver = "", view = "staff", busy = false, run = 0, error = "", bullet = "", S = null, sRun = 0, sT = null;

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
    if (open || !dirty()) show(D.points.find((p) => p.id === (open || sel)) || D.points.find((p) => p.stage === "now") || D.points[0]);
  } catch (e) { if (n !== run) return; error = e.message; }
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
function routeHtml() {
  const L = D.points.filter((p) => view === "staff" || p.list === "sup" || (p.list === "surprise" && p.tease));
  const n = L.filter((p) => p.list === "surprise").length;
  return `<div class="vw" role="group" aria-label="See the roadmap as"><span>See it as</span>${[["staff", "Staff"], ["sup", "Supporter"]].map(([k, l]) => `<button class="bt ${view === k ? "on" : ""}" aria-pressed="${view === k}" data-x="view" data-k="${k}">${l}</button>`).join("")}${view === "sup" ? `<span class="am" role="status">${D.points.length - L.length} hidden from them, ${n} shown as CLASSIFIED</span>` : ""}</div>
  <section class="rt" aria-label="Route">${L.length ? "" : `<p class="no">${D.points.length ? "Supporters can't see any point yet." : "No points yet. Press ＋ Add point."}</p>`}<div class="ln" style="min-width:${L.length * 118}px">${L.map((p, i) => {
    const t = view === "sup" && p.list === "surprise", c = STAGE[p.stage][1], go = p.stage === "done" || p.stage === "now";
    return `<button data-x="pick" data-k="${esc(p.id)}" aria-pressed="${p.id === sel}" class="${p.id === sel ? "on" : ""}"><span class="wh">${t ? "Soon" : esc(p.when)}</span><span class="dm" aria-hidden="true"><i style="background:${i === 0 ? "transparent" : go ? "#22e07a" : "#33424f"}"></i><i class="d" style="border-color:${c};background:${go ? c : "#0b1016"}"></i><i style="background:${i === L.length - 1 ? "transparent" : p.stage === "done" ? "#22e07a" : "#33424f"}"></i></span><b>${t ? "CLASSIFIED" : esc(p.title)}</b><span style="color:${c}">${STAGE[p.stage][0]}</span><span style="color:${LIST[p.list][1]}">${view === "staff" ? LIST[p.list][0] : ""}${!t && p.pct !== null && p.stage !== "done" ? `${view === "staff" ? " · " : ""}${p.pct}%` : ""}</span></button>`; }).join("")}</div>
  <div class="kg">${Object.values(STAGE).map(([l, c], i) => `<span><span style="color:${c}">${i < 2 ? "◆" : "◇"}</span> ${l}</span>`).join("")}</div></section>`;
}
function editHtml() {
  const c = cur();
  if (!c && E && dirty()) return `<div class="gone" role="alert"><b class="am">Someone deleted “${esc(E.title)}” while you were writing.</b><div>${E.bullets.map((b) => "• " + esc(b.text)).join("<br>")}</div><button class="bt cy" data-x="rescue" ${busy ? "disabled" : ""}>Save my text as a new point</button> <button class="bt" data-x="drop">Throw it away</button></div>`;
  if (!c || !E) return "";
  const dy = dirty(), dis = busy ? "disabled" : "", own = c.proj && !D.projects.some((x) => x.id === c.proj) ? [[c.proj, c.projName]] : [];
  return `<div class="co"><section class="bx ed" aria-label="Point">
    <div class="rw"><label style="flex:3 1 240px">Name<input data-f="title" maxlength="80" value="${esc(E.title)}"></label><label style="flex:1 1 140px">Stage<select data-f="stage">${opt(Object.entries(STAGE).map(([k, v]) => [k, v[0]]), E.stage)}</select></label><label style="flex:1 1 110px">Target<input data-f="when" maxlength="24" placeholder="Jan, Spring…" value="${esc(E.when)}"></label></div>
    <div class="pl">Place in this stage <button class="bt" data-x="move" data-k="earlier" data-clean ${dis || (dy ? "disabled" : "")}>← Earlier</button><button class="bt" data-x="move" data-k="later" data-clean ${dis || (dy ? "disabled" : "")}>Later →</button></div>
    <div class="gp"><h2>Pictures</h2><div class="pc" data-drop>${E.images.map((u, i) => `<figure><img src="${esc(u)}" alt="Picture ${i + 1} of ${esc(E.title)}"><figcaption>${i === 0 ? '<span class="cy">Cover</span>' : `<button data-x="cover" data-k="${i}">Make cover</button>`}<button class="rd" data-x="unpic" data-k="${i}" aria-label="Remove picture ${i + 1}">Remove</button></figcaption></figure>`).join("")}
      ${E.images.length < 6 ? `<label class="up">${busy ? "Please wait…" : "＋ Upload or drop"}<input type="file" class="sr" data-f="file" accept="image/png,image/jpeg,image/webp" multiple ${dis}></label>` : ""}</div><small>PNG, JPG or WebP, up to 10 MB each. The cover goes in the Discord post when the point is on the Supporters list.</small></div>
    <div class="gp"><h2>What is in it</h2>${E.bullets.map((b, i) => `<div class="bl"><label><input type="checkbox" data-f="done" data-k="${i}" ${b.done ? "checked" : ""}><span>${esc(b.text)}</span></label><button data-x="unbul" data-k="${i}" aria-label="Remove ${esc(b.text)}">✕</button></div>`).join("")}
      ${E.bullets.length < 20 ? `<div class="ab"><input data-f="bullet" aria-label="New bullet point" placeholder="Add a bullet point" maxlength="160" value="${esc(bullet)}"><button class="bt cy" data-x="addbul">Add</button></div>` : ""}</div>
    <label>Linked project, fills progress by itself${c.pct !== null && E.proj === c.proj ? ` (${c.pct}% done)` : ""}<select data-f="proj">${opt([["", "No project"], ...own, ...D.projects.map((x) => [x.id, x.title])], E.proj)}</select></label>
    <div class="ft"><button class="bt cy" data-x="save" data-dirty ${dis || (dy ? "" : "disabled")}>Save</button><button class="bt" data-x="undo" data-dirty ${dis || (dy ? "" : "disabled")}>Undo changes</button><span role="status" class="st ${dy ? "am" : ""}">${dy ? "Not saved yet" : c.updatedBy ? "Saved by " + esc(c.updatedBy) : "Saved"}</span>${c.canDelete ? `<button class="bt rd" data-x="del" ${dis}>Delete point</button>` : ""}</div></section>
  <section class="bx li" aria-label="Which list is it on"><h2>Which list is it on?</h2><fieldset><legend>New points start on Staff only, so nothing leaks by mistake.</legend>${Object.entries(LIST).map(([k, [n, col, info]]) => { const off = k === "sup" && !D.boss && c.list !== "sup"; return `<label class="${E.list === k ? "on" : ""}${off ? " off" : ""}"><input type="radio" name="road-list" data-f="list" value="${k}" ${E.list === k ? "checked" : ""} ${off ? "disabled" : ""}><span><b style="color:${col}">${n}</b>${info}${off ? " Only Commander and Developer can pick this." : ""}</span></label>`; }).join("")}</fieldset>
    ${E.list === "surprise" ? `<div class="su"><label>Until the reveal, supporters see<select data-f="tease">${opt([["yes", "A CLASSIFIED line, no name or picture"], ["no", "Nothing at all"]], E.tease ? "yes" : "no")}</select></label><label>Reveal date (empty = we reveal it ourselves)<input type="date" data-f="reveal" value="${esc(E.reveal)}" ${D.boss ? "" : "disabled"}></label><p>It moves to Supporters automatically on this date (Pacific time). Nothing is posted: Commander and Developer get an alert to send the update.</p>${D.boss ? `<button class="bt go" data-x="reveal" ${dis}>Reveal now</button>` : ""}</div>` : ""}
    ${D.boss ? "" : "<p>Only Commander and Developer can show points to supporters and send updates.</p>"}</section></div>`;
}
// ── Send update ──
const un = (s) => esc(s.replace(/\\([\\*_~`|>#[\]])/g, "$1").replace(/\u200b/g, ""));
const desc = (t) => t.split("\n").map((l) => { const u = /^__(.+)__$/.exec(l); return `<div>${u ? `<u>${un(u[1])}</u>` : l.split(/((?<!\\)\*\*.+?(?<!\\)\*\*)/).map((s) => (/^\*\*.+\*\*$/.test(s) ? `<b>${un(s.slice(2, -2))}</b>` : un(s))).join("")}</div>`; }).join("");
const card = (e, ping) => `<div class="dc"><b>Cortana</b> <span class="app">APP</span>${ping ? '<div class="pg">@Office of Naval Intelligence</div>' : ""}<div class="em"><b class="t">${esc(e.title)}</b><div class="ds">${desc(e.description)}</div>${e.image ? `<img src="${esc(e.image)}" alt="Cover of the first point that has one">` : ""}</div></div>`;
const sup = () => D.points.filter((x) => x.list === "sup").sort((a, b) => ORDER.indexOf(a.stage) - ORDER.indexOf(b.stage));
const body = () => ({ ids: S.ids.filter((i) => sup().some((x) => x.id === i)), message: S.msg, post: S.post, ping: S.ping, pin: S.pin });
function openSend() {
  S = { ids: sup().filter((x) => x.post !== "sent").map((x) => x.id), msg: sMsg, post: true, ping: true, pin: true, pv: null, err: "", armed: false };
  preview(); draw(); root.querySelector(".sh")?.focus();
}
/** The preview comes from the server: it is exactly what Cortana posts. */
function preview() {
  const n = ++sRun, s = S;
  s.pv = null; s.armed = false; clearTimeout(sT);
  sT = setTimeout(async () => {
    try { const r = await api({ action: "preview", ...body() }); if (n !== sRun || S !== s) return; s.pv = r; s.err = ""; } catch (e) { if (n !== sRun || S !== s) return; s.err = e.message; }
    draw();
  }, 350);
}
function sendHtml() {
  const L = sup(), ids = body().ids, h = [D.points.filter((x) => x.list === "surprise").length, D.points.filter((x) => x.list === "staff").length];
  const why = !S.post && !S.pin ? "Pick where to send it" : S.post && !ids.length ? "Pick at least one point" : !L.length ? "No points for supporters yet" : "";
  const ck = (k, l, off, hot) => `<label class="ck${off ? " off" : ""}${hot ? " hot" : ""}"><input type="checkbox" data-s="${k}" ${S[k] && !off ? "checked" : ""} ${off ? "disabled" : ""}>${l}</label>`;
  return `<button class="lk" data-x="back">← Back to roadmap</button><div class="h1 sh" role="heading" aria-level="1" tabindex="-1" style="border:0;outline:0">SEND ROADMAP UPDATE</div><div class="co"><section class="sl" aria-label="Update"><h3>Points to include</h3>
    ${L.map((x) => `<label class="ck pt"><input type="checkbox" data-s="pt" data-k="${esc(x.id)}" ${ids.includes(x.id) ? "checked" : ""}><span>${esc(x.title)}${x.pct !== null && x.stage !== "done" ? `: ${x.pct}% done` : ""}</span><small>${x.post === "sent" ? "Already sent" : x.post === "changed" ? "Changed" : "New"}</small></label>`).join("") || '<p class="no">No points are on the Supporters list yet.</p>'}
    ${h[0] + h[1] ? `<p class="hd">${h[0] + h[1]} can't be picked: ${h[0]} Surprise, ${h[1]} Staff only. Their names never go in a post.</p>` : ""}
    <label class="ms">Message<textarea rows="3" maxlength="1500" data-s="msg" ${S.post ? "" : "disabled"}>${esc(S.msg)}</textarea></label><h3>Send to</h3>
    ${ck("post", "New post in #patreon-net")}${ck("ping", "Ping all supporters (@Office of Naval Intelligence)", !S.post, 1)}${ck("pin", "Update the pinned roadmap post")}
    ${S.err ? `<p class="er" role="alert">⚠ ${esc(S.err)} <button class="lk" data-x="again">New preview</button></p>` : ""}
    <button class="bt go big" data-x="send" ${busy || !S.pv || why ? "disabled" : ""}>${busy ? "Sending…" : why || (!S.pv ? (S.err ? "Preview unavailable" : "Making the preview…") : S.armed ? "Press again to send" : "Send update")}</button></section>
  <section class="sr2" aria-label="Discord preview"><h3>Discord preview</h3>${S.post && S.pv?.update ? "<small>New post</small>" + card(S.pv.update, S.ping) : ""}${S.pin && S.pv?.pinned ? "<small>Pinned post, the whole roadmap (no ping)</small>" + card(S.pv.pinned) : ""}${S.pv ? "" : `<div class="dc">${S.err ? "Preview unavailable" : "Making the preview…"}</div>`}</section></div>`;
}
async function send() {
  const s = S;
  if (!s.armed) { s.armed = true; return draw(); }
  busy = true; draw();
  try {
    const r = await api({ action: "send", ...body(), hash: s.pv.hash });
    notify((r.warn ? "⚠ " : "✓ ") + r.msg, r.warn); S = null; sMsg = HELLO;
  } catch (e) { s.err = e.message; s.armed = false; notify(e.message, 1); }
  busy = false;
  const err = s.err;
  await load();
  if (S === s) { s.err = err; draw(); } else root.querySelector('[data-x="opensend"]')?.focus();
}

const keyOf = (f) => [f.dataset.x || "", f.dataset.f || "", f.dataset.s || "", f.dataset.k || "", f.name ? f.value : ""].join("|");
function draw() {
  if (!root) return;
  if (!D) { root.innerHTML = `<div class="empty">${error ? `⚠ ${esc(error)}<br><br><button class="bt" data-x="retry">Try again</button>` : "LOADING…"}</div>`; return; }
  // Keep the keyboard (and the text cursor) where it was.
  const f = document.activeElement, k = root.contains(f) && f !== root ? keyOf(f) : null, at = k && "selectionStart" in f ? [f.selectionStart, f.selectionEnd] : null, x = root.querySelector(".rt")?.scrollLeft;
  root.innerHTML = S ? sendHtml() : `<div class="tp"><div class="h1">ROADMAP</div><button class="bt cy" data-x="add" ${busy ? "disabled" : ""}>＋ Add point</button>${D.boss ? '<button class="bt gd" data-x="opensend">Send update to supporters →</button>' : ""}</div>${error ? `<p class="er" role="alert">⚠ ${esc(error)}</p>` : ""}${routeHtml()}${editHtml()}`;
  if (x) { const r = root.querySelector(".rt"); if (r) r.scrollLeft = x; }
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
  if (x === "view") { view = k; return draw(); }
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
  if (x === "add") { if (await leave()) act({ action: "create" }, (id) => id); return; }
  if (x === "opensend") { if (await leave()) { show(cur()); openSend(); } return; }
  if (x === "save") return save();
  if (x === "move") return act({ action: "move", id: sel, dir: k });
  if (x === "send") return send();
  if (x === "reveal") { if (await ask({ kind: "warn", title: "REVEAL THIS POINT?", body: "It moves to the Supporters list. They see it when you send the next update.", go: "REVEAL" })) save({ list: "sup", reveal: "" }); return; }
  if (x === "del") { if (await ask({ kind: "danger", title: "DELETE THIS POINT?", body: "It goes from the roadmap with its pictures. Posts already in Discord stay.", item: cur().title, go: "DELETE" })) act({ action: "delete", id: sel, version: ver }, D.points.find((p) => p.id !== sel)?.id); }
}
function input(ev) {
  const t = ev.target, f = t.dataset.f, s = t.dataset.s;
  if (s && S) {
    if (s === "msg") { if (ev.type !== "input") return; S.msg = sMsg = t.value; preview(); const b = root.querySelector('[data-x="send"]'); if (b) { b.disabled = true; b.textContent = "Making the preview…"; } return; }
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
#${ROOT} .vw{display:flex;flex-wrap:wrap;align-items:center;gap:8px;margin:14px 0;color:#aebdcc}#${ROOT} .rt{position:relative;overflow-x:auto;border:1px solid rgba(0,217,255,.25);background:var(--p);padding:18px 10px 14px}#${ROOT} .ln{display:flex}
#${ROOT} .ln button{position:relative;flex:1 1 0;min-width:0;display:flex;flex-direction:column;align-items:center;gap:8px;padding:6px 0 10px;background:none;border:0;color:#aeb9c4;font-size:12.5px;text-align:center}#${ROOT} .ln button:hover{background:rgba(0,217,255,.05)}#${ROOT} .ln button.on{background:rgba(0,217,255,.12)}#${ROOT} .wh{min-height:18px}
#${ROOT} .dm{display:flex;align-items:center;width:100%}#${ROOT} .dm i{flex:1;height:3px}#${ROOT} .dm i.d{flex:none;width:22px;height:22px;border:3px solid;transform:rotate(45deg)}#${ROOT} .ln b{width:100%;padding:4px 8px 0;font:700 16px/1.2 Rajdhani,sans-serif;color:#fff;overflow-wrap:anywhere}#${ROOT} .kg{display:flex;flex-wrap:wrap;gap:4px 20px;padding:12px 12px 0;font-size:12.5px;color:#aeb9c4}
#${ROOT} .gone{margin-top:16px;padding:16px 20px;border:1px solid #f59e0b;background:var(--p);line-height:2;overflow-wrap:anywhere}#${ROOT} .co{display:flex;flex-wrap:wrap;gap:16px;align-items:flex-start;margin-top:16px}#${ROOT} .bx{min-width:0;display:flex;flex-direction:column;gap:16px;padding:16px 20px;border:1px solid rgba(0,217,255,.25);background:var(--p)}#${ROOT} .ed{flex:3 1 460px}#${ROOT} .li{flex:2 1 320px;border-color:rgba(201,162,39,.6);background:#12100a}
#${ROOT} h2{margin:0;font:700 17px Rajdhani,sans-serif;color:#00D9FF}#${ROOT} .li h2{font-size:19px;color:#f0d070}#${ROOT} h3{margin:6px 0 0;font-weight:400;font-size:16px;color:#fff}#${ROOT} .rw{display:flex;flex-wrap:wrap;gap:12px}#${ROOT} .bx label{color:#aebdcc;font-size:13px}
#${ROOT} input:not([type=checkbox]):not([type=radio]):not([type=file]),#${ROOT} select,#${ROOT} textarea{display:block;width:100%;min-height:44px;margin-top:4px;padding:8px 12px;background:#070a0f;border:1px solid rgba(0,217,255,.3);color:#fff;font:inherit;font-size:14px}#${ROOT} input:disabled,#${ROOT} textarea:disabled{opacity:.5}
#${ROOT} .pl{display:flex;flex-wrap:wrap;align-items:center;gap:8px;font-size:13px;color:#aebdcc}#${ROOT} .gp{display:flex;flex-direction:column;gap:8px}#${ROOT} .pc{display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:10px}#${ROOT} figure{position:relative;margin:0;aspect-ratio:16/10;overflow:hidden;border:1px solid rgba(0,217,255,.3);background:#10212c}#${ROOT} figure img{width:100%;height:100%;object-fit:cover}
#${ROOT} figcaption{position:absolute;inset:auto 0 0;display:flex;align-items:center;justify-content:space-between;padding:0 8px;background:rgba(0,0,0,.75);font-size:12px}#${ROOT} figcaption button{min-height:34px;background:none;border:0;color:#fff}#${ROOT} figcaption .rd{color:#ff4d4d}#${ROOT} .bx .up{position:relative;display:grid;place-items:center;aspect-ratio:16/10;border:2px dashed rgba(0,217,255,.5);color:#00D9FF;font-size:14px;cursor:pointer}
#${ROOT} .bl{display:flex;align-items:center;border:1px solid rgba(255,255,255,.08);background:#0e151c}#${ROOT} .bl label{flex:1;min-width:0;display:flex;align-items:center;gap:12px;min-height:44px;padding:6px 12px;color:#fff;font-size:14px;cursor:pointer;overflow-wrap:anywhere}#${ROOT} .bl button{min-height:44px;padding:0 14px;background:none;border:0;color:#aebdcc}#${ROOT} input[type=checkbox]{width:21px;height:21px;flex:none;margin:0;accent-color:#00D9FF}#${ROOT} .bl input{accent-color:#22e07a}#${ROOT} .ab{display:flex;gap:8px;align-items:flex-end}
#${ROOT} .ft{position:sticky;bottom:0;display:flex;flex-wrap:wrap;align-items:center;gap:10px;margin:0 -20px -16px;padding:12px 20px;border-top:1px solid rgba(0,217,255,.25);background:var(--p)}#${ROOT} .st{margin-right:auto;font-size:13px;color:#aebdcc}
#${ROOT} fieldset{margin:0;padding:0;border:0;display:flex;flex-direction:column;gap:8px}#${ROOT} legend{padding:0 0 8px;font-size:13px;color:#b9b39f}#${ROOT} fieldset label{display:flex;gap:12px;padding:10px 13px;border:1px solid rgba(255,255,255,.14);color:#c9c4b4;cursor:pointer}#${ROOT} fieldset label.on{border-color:#c9a227;background:rgba(201,162,39,.16)}#${ROOT} .off{opacity:.5}#${ROOT} fieldset b{display:block;font-weight:400;font-size:16px}#${ROOT} input[type=radio]{width:20px;height:20px;flex:none;margin:2px 0 0;accent-color:#c9a227}#${ROOT} .su{display:flex;flex-direction:column;gap:12px;padding-top:14px;border-top:1px solid rgba(201,162,39,.4)}
#${ROOT} .sl,#${ROOT} .sr2{flex:1 1 440px;min-width:0;display:flex;flex-direction:column;gap:8px}#${ROOT} .ck{display:flex;align-items:center;gap:12px;min-height:44px;color:#fff;cursor:pointer}#${ROOT} .ck.hot{padding:0 12px;border-left:3px solid #f59e0b;background:rgba(245,158,11,.1)}#${ROOT} .ck.pt{padding:6px 14px;border:1px solid rgba(255,255,255,.12);background:var(--p)}#${ROOT} .ck span{flex:1;min-width:0;overflow-wrap:anywhere}#${ROOT} .ms{font-size:16px;color:#fff}#${ROOT} .hd{padding:10px 14px;border:1px solid rgba(201,162,39,.6);background:#12100a;color:#f0d070;font-size:13.5px}#${ROOT} .er{margin:12px 0 0;padding:8px 12px;border-left:3px solid #ff4d4d;background:rgba(255,77,77,.1);color:#fff;font-size:13.5px}
#${ROOT} .dc{padding:18px 20px;background:#313338;color:#dbdee1;font:400 15px/1.45 'Segoe UI',system-ui,sans-serif}#${ROOT} .dc b{font-weight:600;color:#fff}#${ROOT} .app{padding:1px 5px;border-radius:3px;background:#4752c4;color:#fff;font-size:11px}#${ROOT} .pg{margin-top:4px;color:#c9cdfb}#${ROOT} .em{display:flex;flex-direction:column;gap:12px;margin-top:8px;padding:14px 16px;border:1px solid #1e1f22;border-left:4px solid #c9a227;border-radius:4px;background:#2b2d31}#${ROOT} .em .t{font-size:17px}#${ROOT} .ds div{min-height:1.4em;white-space:pre-wrap;overflow-wrap:anywhere}#${ROOT} .em img{width:100%;max-height:420px;object-fit:contain;border-radius:4px}
`;
// Opened from its project: show that point (asks first if you have unsaved text).
window.addEventListener("ws:open", async (e) => {
  if (e.detail?.kind !== "point" || !root) return;
  if (e.detail.id === sel && !S) return;
  if (!(await leave())) return;
  S = null; view = "staff"; bullet = ""; show(cur());
  await load(e.detail.id, true); // soft: text typed while it loads stays
});
onReady(() => {
  root = mountPanel("panel-roadmap", ROOT, () => load());
  if (!root) return;
  addCss(ROOT, CSS);
  root.addEventListener("click", click);
  root.addEventListener("input", input);
  root.addEventListener("change", input);
  root.addEventListener("keydown", (e) => { if (e.key === "Enter" && e.target.dataset?.f === "bullet") { e.preventDefault(); addBullet(); } });
  root.addEventListener("dragover", (e) => { if (e.target.closest("[data-drop]")) e.preventDefault(); });
  root.addEventListener("drop", (e) => { if (e.target.closest("[data-drop]")) { e.preventDefault(); if (!busy) upload([...e.dataTransfer.files]); } });
  let t = null;
  window.addEventListener("terminal-live", (e) => { if (e.detail === "roadmap" || e.detail === "projects_v2") { clearTimeout(t); t = setTimeout(() => { if (shown() && !busy) load(); }, 500); } });
  addEventListener("beforeunload", (e) => { if (dirty() || bullet.trim()) e.preventDefault(); });
  draw();
});
