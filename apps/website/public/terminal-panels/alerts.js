/**
 * ALERT CENTRE (approved mock 2026-12-22) — website Terminal. Same data and rules as the Hub (lib/alerts/core.ts):
 * NEEDS AN ANSWER (stays until answered) · FOR YOU (clears when you open it) · GOOD TO KNOW (joined by kind) · EARLIER (already read).
 * Phone switches per level are the same ones as Profile → PHONE & SOUNDS.
 */
import { addCss, esc, mountPanel, notify, onReady } from "./_common.js";
import { kindOf } from "./sounds.js";

const API = "/api/terminal/alerts", ROOT = "alertC";
const LEVELS = [["ask", "Needs an answer", "Stays here until it is answered", "#f59e0b", ["invite", "ticket", "bct"]], ["you", "For you", "Clears when you open it", "#00D9FF", ["message", "tag", "op", "event", "project", "rank", "note"]],
  ["fyi", "Good to know", "Similar alerts are grouped in one line", "#9fb0c0", ["net", "staff"]]];
let D = null, old = null, tab = "all", open = null, root = null, busy = false, run = 0, error = "";

const ago = (iso) => { const t = Date.parse(iso); if (!t) return ""; const m = Math.round((Date.now() - t) / 60000); return m < 1 ? "just now" : m < 60 ? `${m} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} d ago`; };
const sub = (...x) => esc(x.filter(Boolean).join(" · "));
const shown = () => !document.hidden && !document.getElementById("panel-alerts")?.classList.contains("hidden");
async function api(body, qs = "") {
  const r = await fetch(API + qs, { cache: "no-store", ...(body ? { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) } : {}) });
  const b = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(b.error || `Error ${r.status}`);
  return b;
}
async function load() {
  const n = ++run;
  try { const d = await api(); if (n !== run) return; D = d; error = ""; } catch (e) { if (n !== run) return; error = e.message; }
  draw();
}
/** Which page an alert opens (null = only mark it as read). */
function target(a) {
  if (a.event?.startsWith("roadmap.")) return () => window.showPanel?.("panel-roadmap");
  if (a.projectId) return () => window.dispatchEvent(new CustomEvent("ws:open", { detail: { kind: "project", id: a.projectId } }));
  if (a.noteId) return () => window.dispatchEvent(new CustomEvent("ws:open", { detail: { kind: "note", id: a.noteId } }));
  const k = kindOf(a.type, a.title, a.event);
  if (k === "message" || (k === "tag" && a.type === "message")) return () => (a.convId && window.openMessagesV2 ? window.openMessagesV2(a.convId) : window.showPanel?.("panel-msg2"));
  const p = { project: "panel-projects", invite: "panel-projects", tag: "panel-projects", note: "panel-notes", ticket: "panel-tickets", bct: "panel-register", op: "panel-events", event: "panel-events", staff: "panel-dashboard" }[k];
  return p ? () => window.showPanel?.(p) : null;
}
const all = () => [...(D?.you || []), ...(D?.fyi || []).flatMap((g) => g.items), ...(old?.items || [])];
const row = (a, c, small) => `<div class="r${small ? " s" : ""}${a.read ? " rd" : ""}"><div><b>${esc(a.title)}</b><small>${sub(a.body, ago(a.at))}</small></div>${target(a) ? `<button class="bt" style="color:${c}" data-x="open" data-id="${esc(a.id)}">Open</button>` : a.read ? "" : `<button class="bt" style="color:${c}" data-x="ok" data-id="${esc(a.id)}">OK</button>`}</div>`;
function level([id, name, info, c]) {
  const L = D[id], n = L.length, ids = id === "ask" ? 0 : id === "you" ? n : L.reduce((s, g) => s + g.items.length, 0);
  const body = id === "ask" ? L.map((a) => `<div class="r"><div><b>${esc(a.title)}</b><small>${sub(a.body, ago(a.at))}</small></div><button class="bt" style="color:${c}" data-x="ask" data-k="${esc(a.key)}">${a.kind === "invite" ? "Answer" : a.kind === "ticket" ? "Open tickets" : "Review"}</button></div>`).join("")
    : id === "you" ? L.map((a) => row(a, c)).join("")
    : L.map((g) => (g.items.length === 1 ? row(g.items[0], c) : `<div class="r"><div><b>${esc(g.title)}</b><small>Last one ${esc(ago(g.at))}</small></div><button class="bt" style="color:${c}" aria-expanded="${open === g.key}" data-x="grp" data-k="${esc(g.key)}">${open === g.key ? "Hide" : "See them"}</button></div>${open === g.key ? g.items.map((a) => row(a, c, 1)).join("") : ""}`)).join("");
  return `<section class="lv${id === "ask" && n ? " hot" : ""}" aria-label="${name}"><div class="lh"><h2 style="color:${c}">${name} · ${n}</h2><span>${info}</span>${ids > 1 ? `<button class="lk" data-x="all" data-k="${id}" ${busy ? "disabled" : ""}>Mark all as read</button>` : ""}</div>${body || '<div class="cl">✓ All clear</div>'}</section>`;
}
function phone() {
  if (!D.phone.count) return `<p>Phone alerts are not set up. Open the 505th website on your phone, then <a href="/profile?tab=phone">Profile → Phone &amp; Sounds</a>.</p>`;
  return LEVELS.map(([id, name, , c, kinds]) => { const v = kinds.map((k) => D.phone.ev[k] !== false), s = v.every(Boolean) ? "on" : v.some(Boolean) ? "some" : "off";
    return `<button class="sw ${s}" data-x="phone" data-k="${id}" aria-disabled="${busy}" aria-pressed="${s === "on" ? "true" : s === "some" ? "mixed" : "false"}"><i aria-hidden="true">${s === "on" ? "✓" : s === "some" ? "◐" : ""}</i>${name}${s === "on" ? "" : s === "some" ? ": some" : ": off"}</button>`; }).join("")
    + `<p>“Some” means only some alerts of that level. When someone shares a note with you, it uses “Needs an answer”. Your own note reminders use “For you”. <a href="/profile?tab=phone">Set each alert, quiet time and sounds</a>. In quiet time your phone waits, then sends one summary.</p>`;
}
function draw() {
  if (!root) return;
  if (!D) { root.innerHTML = `<div class="empty">${error ? `⚠ ${esc(error)}<br><br><button class="bt" data-x="retry">Try again</button>` : "LOADING…"}</div>`; return; }
  const f = document.activeElement, list = () => [...root.querySelectorAll("[data-x]")], at = list().indexOf(f), back = at < 0 ? null : [f.dataset.x, f.dataset.k || "", f.dataset.id || ""]; // keep the keyboard where it was
  root.innerHTML = `<div class="tp"><div class="h1">ALERT CENTRE</div>${[["all", "All"], ...LEVELS].map(([k, l]) => `<button class="tb ${tab === k ? "on" : ""}" aria-pressed="${tab === k}" data-x="tab" data-k="${k}">${l}</button>`).join("")}</div>
  ${error ? `<div class="er" role="alert">⚠ ${esc(error)}</div>` : ""}
  <div class="co"><div class="ma">${LEVELS.filter(([k]) => tab === "all" || tab === k).map(level).join("")}
    ${D.more ? `<p>+ ${D.more} older unread alerts. They show here when you clear some of these.</p>` : ""}
    ${tab === "all" ? `<section class="lv" aria-label="Earlier alerts"><div class="lh"><h2>Earlier</h2><span>Alerts you already read</span></div>${old ? old.items.map((a) => row(a, "#9fb0c0")).join("") || '<div class="cl">Nothing here yet</div>' : ""}${!old || old.next ? `<div class="cl"><button class="bt" data-x="old" ${busy ? "disabled" : ""}>${old ? "Show more" : "Show earlier alerts"}</button></div>` : ""}</section>` : ""}</div>
  <aside><h2>Which levels reach my phone</h2>${phone()}</aside></div>`;
  if (back) { const l = list(); (l.find((b) => b.dataset.x === back[0] && (b.dataset.k || "") === back[1] && (b.dataset.id || "") === back[2]) ?? l[Math.min(at, l.length - 1)])?.focus({ preventScroll: true }); } // row gone → the button that took its place
}
async function read(ids) {
  busy = true;
  try { await api({ ids }); old = null; } catch (e) { notify("NOT SAVED: " + e.message, 1); }
  busy = false;
  await load();
}
async function click(e) {
  const b = e.target.closest("[data-x]"); if (!b || b.disabled) return;
  const { x, k, id } = b.dataset;
  if (x === "retry") return load();
  if (x === "tab") { tab = k; return draw(); }
  if (x === "grp") { open = open === k ? null : k; return draw(); }
  if (x === "ask") { const a = D.ask.find((i) => i.key === k); if (!a) return; return a.kind === "invite" ? target(a)() : window.showPanel?.(a.kind === "ticket" ? "panel-tickets" : "panel-register"); }
  if (x === "open" || x === "ok") { const a = all().find((i) => i.id === id); if (!a) return; if (!a.read) read([id]); if (x === "open") target(a)?.(); return; }
  if (busy) return;
  if (x === "all") return read(k === "you" ? D.you.map((a) => a.id) : D.fyi.flatMap((g) => g.items.map((a) => a.id)));
  if (x === "old") {
    busy = true;
    try { const r = await api(null, "?earlier=" + encodeURIComponent(old?.next || "")); old = { items: [...(old?.items || []), ...r.items], next: r.next }; } catch (err) { notify("COULD NOT LOAD: " + err.message, 1); }
    busy = false; return draw();
  }
  if (x === "phone") {
    const kinds = LEVELS.find((l) => l[0] === k)[4], on = !kinds.every((i) => D.phone.ev[i] !== false), ev = Object.fromEntries(kinds.map((i) => [i, on]));
    busy = true; draw();
    try { await api({ phoneEv: ev }); } catch (err) { notify("NOT SAVED: " + err.message, 1); }
    busy = false; await load(); // also drops an older answer that is still on its way
  }
}

const CSS = `
#${ROOT} .tp{display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin-bottom:16px}#${ROOT} .tp .h1{border:0;padding:0;margin-right:auto}
#${ROOT} button{font:inherit;cursor:pointer}#${ROOT} button:disabled{opacity:.45;cursor:default}#${ROOT} button:focus-visible,#${ROOT} a:focus-visible{outline:2px solid #f59e0b;outline-offset:2px}
#${ROOT} .tb,#${ROOT} .bt,#${ROOT} .sw{min-height:40px;padding:6px 15px;background:none;border:1px solid rgba(255,255,255,.2);color:#aebdcc;font-size:13px}#${ROOT} .tb.on{border-color:#00D9FF;background:rgba(0,217,255,.1);color:#fff}
#${ROOT} .bt{border-color:currentColor;color:#d6dde6;flex-shrink:0}#${ROOT} .bt:hover{background:rgba(255,255,255,.06)}
#${ROOT} .co{display:flex;flex-wrap:wrap;gap:20px;align-items:flex-start}#${ROOT} .ma{flex:3 1 480px;min-width:0;display:flex;flex-direction:column;gap:16px}
#${ROOT} aside{flex:2 1 300px;min-width:0;display:flex;flex-direction:column;gap:10px;padding:16px 18px;border:1px solid var(--l);background:var(--p)}
#${ROOT} h2{margin:0;font:700 18px Rajdhani,sans-serif;color:#d6dde6}#${ROOT} p{margin:0;font-size:12.5px;line-height:1.6;color:#aebdcc}#${ROOT} a{color:#00D9FF}
#${ROOT} .lv{border:1px solid var(--l);background:var(--p)}#${ROOT} .lv.hot{border-color:rgba(245,158,11,.6)}
#${ROOT} .lh{display:flex;flex-wrap:wrap;align-items:baseline;gap:4px 14px;padding:12px 16px}#${ROOT} .lh span{font-size:12.5px;color:#aebdcc}#${ROOT} .lk{margin-left:auto;background:none;border:0;color:#00D9FF;font-size:12.5px}
#${ROOT} .r{display:flex;flex-wrap:wrap;align-items:center;gap:12px;padding:11px 16px;border-top:1px solid rgba(255,255,255,.07)}#${ROOT} .r.s{padding-left:34px;background:rgba(0,0,0,.2)}#${ROOT} .r>div{flex:1 1 240px;min-width:0;overflow-wrap:anywhere}
#${ROOT} .r b{display:block;font-weight:400;font-size:15px;color:#fff}#${ROOT} .r.rd b{color:#aeb9c4}#${ROOT} .r small{font-size:12.5px;color:#aebdcc}#${ROOT} .cl{padding:14px 16px;border-top:1px solid rgba(255,255,255,.07);font-size:14px;color:#aebdcc}
#${ROOT} .sw{text-align:left}#${ROOT} .sw.off{background:#080d12}#${ROOT} .sw i{margin-right:6px;font-style:normal}#${ROOT} .sw.on{border-color:#22e07a;background:rgba(34,224,122,.12);color:#fff}#${ROOT} .sw.on i{color:#22e07a}#${ROOT} .sw.some{border-color:#f59e0b;background:rgba(245,158,11,.12);color:#fff}#${ROOT} .sw.some i{color:#f59e0b}
#${ROOT} .er{margin-bottom:14px;padding:8px 12px;border-left:3px solid #ff4d4d;background:rgba(255,77,77,.1);color:#fff;font-size:13px}
`;
onReady(() => {
  root = mountPanel("panel-alerts", ROOT, () => load());
  if (!root) return;
  addCss(ROOT, CSS);
  root.addEventListener("click", click);
  let t = null;
  const soon = () => { clearTimeout(t); t = setTimeout(() => { if (shown() && !busy) load(); }, 600); };
  window.addEventListener("terminal-live", (e) => { if (["notifications", "projects_v2", "tickets", "users"].includes(e.detail)) soon(); });
  document.addEventListener("visibilitychange", soon);
  draw();
});
