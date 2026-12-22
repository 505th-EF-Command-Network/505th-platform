/**
 * INVITE CARD (approved 2026-12-22) — website Terminal. Same rules as the Hub (InviteCard.tsx):
 * a project invite in the middle of the screen. Waits while you type, have a window open, look at another tab or are on DO NOT DISTURB.
 * ACCEPT opens the project · DECLINE tells the sender · LATER / ✕ / Esc closes it until you open the Terminal again or get a reminder.
 * The list comes from nav-v2.js ("invites:list"). Showing the card tells the sender "Seen". Shared notes don't use it.
 */
import { addCss, esc, getMe, notify, onReady } from "./_common.js";

const API = "/api/terminal/projects", KEY = "505inv";
const keyOf = (i) => `${i.id}:${i.remindedISO || i.atISO}`;
let list = [], ov = null, shownKey = "", done = 0, busy = false, lastKey = 0, back = null, status, pause = 0; // status: undefined = not known yet (the card waits)
let off = new Set();
try { off = new Set(JSON.parse(sessionStorage.getItem(KEY) || "[]")); } catch { /* storage off */ }
const seen = new Set();
const hide = (keys) => { keys.forEach((k) => off.add(k)); try { sessionStorage.setItem(KEY, JSON.stringify([...off].slice(-200))); } catch { /* storage off */ } };
const queue = () => list.filter((i) => !off.has(keyOf(i)));
const dnd = () => status?.state === "dnd" && !(status.untilISO && Date.parse(status.untilISO) < Date.now());
const editable = (t) => /^(INPUT|TEXTAREA|SELECT)$/.test(t?.tagName) || !!t?.isContentEditable;
/** The cursor is in a box that has text in it (an unfinished comment, note, task …). */
const unfinished = () => { const t = document.activeElement; return editable(t) && t.tagName !== "SELECT" && !/^(checkbox|radio|range|button)$/.test(t.type || "") && !!(t.value ?? t.textContent ?? "").trim(); };
const ready = () => !document.hidden && document.hasFocus() && status !== undefined && !dnd() && Date.now() >= pause && Date.now() - lastKey >= 15000 && !unfinished() && !windowOpen();
const windowOpen = () => [...document.querySelectorAll('[aria-modal="true"],.v2m,.pj-ov,#tb2K:not([hidden]),#tb2Lo:not([hidden])')].some((e) => !ov?.contains(e) && e.getClientRects().length > 0);

async function post(body) {
  const r = await fetch(API, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  const b = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(b.error || `Error ${r.status}`);
  return b;
}
function close() {
  if (!ov) return;
  ov.remove(); ov = null; shownKey = "";
  if (back?.isConnected) back.focus();
  back = null;
}
function draw() {
  const q = queue(), i = q[0];
  if (!i) { done = 0; return close(); }
  if (ov && shownKey === keyOf(i)) { const c = ov.querySelector("[data-n]"); if (c) c.textContent = done + q.length > 1 ? `${done + 1} OF ${done + q.length}` : ""; return; }
  // Another invite than the one on screen: check again if this is a good moment.
  if (ov) close();
  if (!ready()) return;
  {
    back = document.activeElement;
    ov = document.createElement("div"); ov.id = "inv505";
    document.body.appendChild(ov);
    ov.addEventListener("click", click);
    ov.addEventListener("keydown", keys);
  }
  shownKey = keyOf(i);
  ov.innerHTML = `<div class="ic" role="dialog" aria-modal="true" aria-labelledby="icT" tabindex="-1"><div class="ih"><img src="/images/android-chrome-192x192.png" alt="">505TH COMMAND NETWORK<span data-n>${done + q.length > 1 ? `${done + 1} OF ${done + q.length}` : ""}</span><button data-a="all" aria-label="Close, answer later">${q.length > 1 ? "CLOSE ALL ✕" : "✕"}</button></div>
    <div class="ib"><p class="k">${i.remindedISO ? "Reminder: you have an invite" : "You have an invite"}</p><h2 id="icT">${esc(i.by)} invited you to ${esc(i.title)}</h2><p>A project is a shared task list with pictures and team chat.</p>
      <dl><dt>You can</dt><dd>${i.role === "viewer" ? "read and comment (viewer)" : "add and finish tasks (editor)"}</dd>${i.message ? `<dt>Message</dt><dd>“${esc(i.message)}”</dd>` : ""}<dt>Find it later</dt><dd>Workspace → Project Tracker</dd></dl><p class="er" role="alert" hidden></p></div>
    <div class="ia"><button class="go" data-a="yes">Accept and open</button><button data-a="later">Later</button><button data-a="no">Decline</button></div></div>`;
  ov.firstElementChild.focus(); // the card, never a button: a stray Enter can't answer for you
  if (!seen.has(shownKey)) { seen.add(shownKey); tellSeen(i, 1); }
}
/** Tell the sender "Seen". No connection → try again, 5 times in all. */
function tellSeen(i, n) { post({ action: "invite.seen", id: i.id, inviteAt: i.atISO }).catch(() => { if (n < 5) setTimeout(() => tellSeen(i, n + 1), 30000); }); }
async function click(e) {
  const a = e.target.closest("[data-a]")?.dataset.a, i = list.find((x) => keyOf(x) === shownKey);
  if (!a || busy || !i) return;
  if (a === "all") { hide(queue().map(keyOf)); return close(); }
  if (a === "later") { hide([keyOf(i)]); done++; return draw(); }
  const card = ov, btns = card.querySelectorAll("button"), er = card.querySelector(".er");
  card.firstElementChild.focus(); // before the buttons switch off, so the keyboard stays in the card
  busy = true; er.hidden = true; btns.forEach((b) => (b.disabled = true));
  try {
    const r = await post({ action: "respond", id: i.id, accept: a === "yes", inviteAt: i.atISO });
    if (r.warn) notify(r.msg, 1); else notify("✓ " + String(r.msg || "Saved").toUpperCase());
    hide([keyOf(i)]); done++; busy = false;
    if (a === "yes") pause = Date.now() + 120000; // look at the project first; other invites wait 2 minutes
    if (a === "yes") window.dispatchEvent(new CustomEvent("ws:open", { detail: { kind: "project", id: i.id } }));
    draw();
  } catch (err) {
    busy = false; btns.forEach((b) => (b.disabled = false));
    if (!list.some((x) => keyOf(x) === shownKey)) { notify(err.message, 1); draw(); } // cancelled or replaced meanwhile → the right card, or none
    er.textContent = "⚠ " + err.message; er.hidden = false;
  }
  window.dispatchEvent(new CustomEvent("ws:counts"));
}
function keys(e) {
  e.stopPropagation();
  if (e.key === "Escape") { e.preventDefault(); if (!busy) { hide(queue().map(keyOf)); close(); } return; }
  if (e.key !== "Tab") return;
  const b = [...ov.querySelectorAll("button:not(:disabled)")], n = b.indexOf(document.activeElement);
  e.preventDefault(); // Tab never leaves the card, also while it is sending
  if (!b.length) return;
  b[(n + (e.shiftKey ? (n < 0 ? 0 : -1) : 1) + b.length) % b.length].focus();
}
function tryShow() {
  if (!ov && queue().length) draw();
}

addCss("inv505", `
#inv505{position:fixed;inset:0;z-index:9500;display:grid;place-items:center;padding:20px;background:rgba(0,0,0,.7);backdrop-filter:blur(2px);font-family:'Share Tech Mono',monospace}
#inv505 .ic{width:540px;max-width:100%;max-height:100%;overflow:auto;box-sizing:border-box;background:#0b0f15;border:1px solid #00D9FF;box-shadow:0 18px 50px rgba(0,0,0,.7),0 0 30px rgba(0,217,255,.25);outline:none;animation:icPop .18s ease-out}
@keyframes icPop{from{transform:scale(.96);opacity:0}}@media(prefers-reduced-motion:reduce){#inv505 .ic{animation:none}}
#inv505 .ih{display:flex;align-items:center;gap:8px;padding:8px 14px;border-bottom:1px solid rgba(0,217,255,.15);color:#8d9aa9;font-size:12px;letter-spacing:2px}#inv505 .ih img{width:24px;height:24px}#inv505 .ih span{margin-left:auto;color:#00D9FF}#inv505 .ih button{border:0;padding:4px 8px;font-size:15px}
#inv505 .ib{padding:18px 24px 14px}#inv505 p{margin:0;color:#c6d0da;font-size:14px;line-height:1.5}#inv505 .k{color:#00D9FF;font-size:15px}#inv505 h2{margin:8px 0;font:700 28px/1.15 Rajdhani,sans-serif;color:#fff;overflow-wrap:anywhere}
#inv505 dl{display:grid;grid-template-columns:130px 1fr;gap:6px 0;margin:12px 0 0;padding:12px 14px;background:#0e131b;border:1px solid rgba(255,255,255,.1);font-size:14px}#inv505 dt{color:#8d9aa9}#inv505 dd{margin:0;color:#fff;overflow-wrap:anywhere}
#inv505 .er{margin-top:12px;padding:8px 12px;color:#fff;border-left:3px solid #ff4d4d;background:rgba(255,77,77,.1)}#inv505 .er[hidden]{display:none}
#inv505 .ia{display:flex;flex-wrap:wrap;gap:10px;padding:0 24px 24px}#inv505 button{background:none;border:1px solid rgba(255,255,255,.3);color:#fff;font:inherit;cursor:pointer}#inv505 .ia button{flex:1 1 100px;min-height:46px;font-size:15px}#inv505 .ia .go{flex:2 1 180px;background:#22e07a;border-color:#22e07a;color:#000;font:700 17px Rajdhani,sans-serif}
#inv505 button:hover{border-color:#fff}#inv505 button:disabled{opacity:.5;cursor:default}#inv505 button:focus-visible{outline:2px solid #f59e0b;outline-offset:2px}
`);
onReady(() => {
  for (const ev of ["keydown", "input"]) document.addEventListener(ev, (e) => { if (editable(e.target)) lastKey = Date.now(); }, true);
  window.addEventListener("invites:list", (e) => { list = e.detail || []; if (ov && !busy) draw(); else tryShow(); });
  for (const ev of ["mystatus:changed", "mystatus:live"]) window.addEventListener(ev, (e) => { status = e.detail ?? null; });
  setInterval(tryShow, 1000);
  // Normally the top bar sends the status; this is the backup.
  const ask = () => { if (status === undefined) getMe().then((m) => { if (m && status === undefined) status = m.myStatus ?? null; }).catch(() => {}).finally(() => setTimeout(ask, 10000)); };
  setTimeout(ask, 5000);
});
