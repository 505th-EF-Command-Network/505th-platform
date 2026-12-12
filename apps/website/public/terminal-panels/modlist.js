/**
 * DISCORD → Modlist. Access: "set" (Developer / Command). Same as /modlist in Discord.
 * Import the Arma 3 Launcher preset (.html) → preview (🆕 added / 🗑 removed vs the last list) + extra message
 * → Cortana posts it in the Aux Mod channel with a clean preset file to download.
 * The file is read in the browser; only mod names + Workshop IDs are sent.
 * 12 Dec (approved mock): counts row, ping @Aux Mod Updates, Discord preview, History (modlist_history) with re-download.
 */
import { collection, doc, getDoc, getDocs, limit, onSnapshot, orderBy, query } from "/terminal-shim/firestore.js";
import { onAccess } from "./nav-v2.js";
import { addCss, ask, db, esc, mountPanel, notify, onReady } from "./_common.js";
import { cortanaJob, ukTime } from "./discord-common.js";

let cur = null, next = null, note = "", fileName = "", acc = {}, root = null, busy = false, unsub = null, showAll = false, ping = true, pingSet = false, chanSet = true, hist = [];

function parsePreset(html) {
  const d = new DOMParser().parseFromString(html, "text/html");
  const presetName = (d.querySelector('meta[name="arma:PresetName"]')?.getAttribute("content") || "505th Modlist").trim().slice(0, 100);
  const mods = [], seen = new Set();
  for (const tr of d.querySelectorAll('tr[data-type="ModContainer"]')) {
    const name = (tr.querySelector('[data-type="DisplayName"]')?.textContent || "").replace(/\s+/g, " ").trim().slice(0, 200);
    const id = ((tr.querySelector('a[href*="filedetails"]')?.getAttribute("href") || "").match(/id=(\d+)/) || [])[1];
    if (name && id && !seen.has(id)) { seen.add(id); mods.push({ name, id }); }
  }
  return { mods, presetName };
}
const diff = () => {
  if (!next || !cur?.mods) return null;
  const a = new Set(cur.mods.map((m) => m.id)), b = new Set(next.mods.map((m) => m.id));
  return { added: next.mods.filter((m) => !a.has(m.id)), removed: cur.mods.filter((m) => !b.has(m.id)) };
};
const ws = (m) => `https://steamcommunity.com/sharedfiles/filedetails/?id=${encodeURIComponent(m.id)}`;
const escA = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
/** Same clean preset file Cortana attaches in Discord. */
function downloadPreset(name, mods) {
  const rows = mods.map((m) => `        <tr data-type="ModContainer">\n          <td data-type="DisplayName">${escA(m.name)}</td>\n          <td><span class="from-steam">Steam</span></td>\n          <td><a href="${ws(m)}" data-type="Link">${ws(m)}</a></td>\n        </tr>`).join("\n");
  const html = `<?xml version="1.0" encoding="utf-8"?>\n<html>\n  <head>\n    <meta name="arma:Type" content="preset" />\n    <meta name="arma:PresetName" content="${escA(name)}" />\n    <title>Arma 3</title>\n  </head>\n  <body>\n    <h1>Arma 3  - Preset <strong>${escA(name)}</strong></h1>\n    <div class="mod-list">\n      <table>\n${rows}\n      </table>\n    </div>\n  </body>\n</html>\n`;
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([html], { type: "text/html" }));
  a.download = `${String(name).replace(/[^\w-]+/g, "_").slice(0, 60) || "505th_Modlist"}.html`;
  a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
async function loadExtra() {
  try { const s = (await getDoc(doc(db, "settings", "cortana"))).data?.() || {}; pingSet = !!s.aux?.pingRoleId; chanSet = !!(s.modlistChannelId || s.aux?.channelId); } catch (_) {}
  try { hist = (await getDocs(query(collection(db, "modlist_history"), orderBy("atISO", "desc"), limit(30)))).docs.map((x) => ({ id: x.id, ...x.data() })); } catch (_) { hist = []; }
  if (root && !busy) draw();
}
function previewHtml(d) {
  const name = next?.presetName || cur?.presetName || "505th Modlist", n = (next?.mods || cur?.mods || []).length;
  const lines = d ? [...d.added.slice(0, 4).map((m) => "🆕 " + esc(m.name)), ...d.removed.slice(0, 3).map((m) => "🗑 " + esc(m.name))] : [];
  return `<div class="ml-dc">${ping && pingSet ? '<div class="pg">@Aux Mod Updates</div>' : ""}<b>📦 ${esc(name)} · ${n} mods</b>${note.trim() ? `<p>${esc(note.trim())}</p>` : ""}
    ${d ? `<div class="df"><span style="color:#22e07a">🆕 Added (${d.added.length})</span> · <span style="color:#ff4d4d">🗑 Removed (${d.removed.length})</span><br><small>${lines.join(" · ")}${d.added.length + d.removed.length > 7 ? " · …" : ""}</small></div>` : ""}
    <div class="fl">📄 ${esc(String(name).replace(/[^\w-]+/g, "_"))}.html</div><small class="sub">+ full mod list with Workshop links</small></div>`;
}
const modRow = (m, n, cls = "") => `<li class="${cls}"><span class="n">${String(n + 1).padStart(2, "0")}</span><a href="${ws(m)}" target="_blank" rel="noopener">${esc(m.name)}</a></li>`;

function draw() {
  if (!acc.set) { root.innerHTML = '<div class="panel-title">MODLIST</div><div class="empty">Only Developers / Command can post the modlist. Members can use /modlist in Discord.</div>'; return; }
  const d = diff(), list = next?.mods || cur?.mods || [];
  root.innerHTML = `<div class="panel-title">MODLIST</div><div class="ml-sub">IMPORT THE ARMA 3 LAUNCHER PRESET → CHECK WHAT CHANGED → CORTANA POSTS IT WITH A PRESET TO DOWNLOAD · SAME AS /modlist IN DISCORD</div>
  <div class="ml-st"><div><b>${(cur?.mods || []).length}</b><span>MODS IN CURRENT LIST</span></div><div><b style="color:#22e07a">${d ? "+" + d.added.length : "—"}</b><span>ADDED (NEW FILE)</span></div>
    <div><b style="color:#ff4d4d">${d ? "−" + d.removed.length : "—"}</b><span>REMOVED (NEW FILE)</span></div><div><b class="sm">${cur?.updatedAtISO ? esc(ukTime(cur.updatedAtISO)) : "NEVER"}</b><span>LAST POSTED${cur?.byName ? " · " + esc(String(cur.byName).toUpperCase()) : ""}</span></div></div>
  <div class="ml-g"><div class="ml-card">
    <label class="ml-drop" tabindex="0" id="mlDrop"><input type="file" id="mlFile" accept=".html,.htm,text/html" hidden>
      ⇪ ${fileName ? esc(fileName) : "DROP THE PRESET .HTML HERE"}<br><small>Arma 3 Launcher → Mods → Preset → … → Export to file</small></label>
    ${next ? `<div class="ml-ok">✓ ${next.mods.length} MODS IN “${esc(next.presetName)}”</div>` : ""}
    ${d ? `<div class="ml-2"><div class="ml-box ad"><b>🆕 ADDED (${d.added.length})</b>${d.added.length ? `<ul>${d.added.map((m) => `<li>${esc(m.name)}</li>`).join("")}</ul>` : "<p>—</p>"}</div>
      <div class="ml-box rm"><b>🗑 REMOVED (${d.removed.length})</b>${d.removed.length ? `<ul>${d.removed.map((m) => `<li>${esc(m.name)}</li>`).join("")}</ul>` : "<p>—</p>"}</div></div>` : next && !cur ? '<p class="ml-n">FIRST MODLIST — NOTHING TO COMPARE WITH YET.</p>' : ""}
    <label class="lbl" for="mlNote">EXTRA MESSAGE (OPTIONAL)</label><textarea class="fld" id="mlNote" rows="3" maxlength="1500" placeholder="e.g. Added JSG uniforms, removed the old Pelican pack. Update before Saturday's op!">${esc(note)}</textarea>
    <div class="ml-pr"><label><input type="checkbox" id="mlPing" ${ping && pingSet ? "checked" : ""} ${pingSet ? "" : "disabled"}> PING @AUX MOD UPDATES</label><span class="ml-n" id="mlCnt">${note.length} / 1500</span></div>
    ${pingSet ? "" : '<p class="ml-n" style="margin:4px 0 0">NO PING ROLE SET — CORTANA SETUP → AUX MOD UPDATES</p>'}
    ${next ? `<label class="lbl">DISCORD PREVIEW</label><div id="mlPrev">${previewHtml(d)}</div>` : ""}
    <div class="ml-ft"><span class="ml-n">${chanSet ? "POSTS IN THE AUX MOD CHANNEL (CORTANA SETUP)" : '<b style="color:#f59e0b">⚠ NO AUX MOD CHANNEL — SET IT IN CORTANA SETUP</b>'}</span><button class="b gold" data-x="post" ${!next || busy ? "disabled" : ""}>${busy ? "POSTING…" : next ? `POST ${next.mods.length} MODS` : "IMPORT A PRESET FIRST"}</button></div>
  </div>
  <div class="ml-card"><div class="ml-hd"><b>${next ? "NEW LIST (PREVIEW)" : "CURRENT LIST"}</b><span class="ml-n">${cur?.updatedAtISO ? `LAST POSTED ${esc(ukTime(cur.updatedAtISO))} BY ${esc(cur.byName || "—")}${cur.jumpUrl ? ` · <a href="${esc(cur.jumpUrl)}" target="_blank" rel="noopener">OPEN IN DISCORD ↗</a>` : ""}` : "NOTHING POSTED YET"}</span></div>
    ${list.length ? `<ol class="ml-list">${(showAll ? list : list.slice(0, 40)).map((m, n) => modRow(m, n, d?.added.some((x) => x.id === m.id) ? "new" : "")).join("")}</ol>${list.length > 40 ? `<button class="b" data-x="all">${showAll ? "SHOW LESS" : `SHOW ALL ${list.length}`}</button>` : ""}` : '<div class="empty">No mods yet.</div>'}
    <div style="margin-top:10px;display:flex;gap:8px">${next ? '<button class="b" data-x="clear">✕ CLEAR IMPORT</button>' : ""}${cur?.mods?.length ? '<button class="b" data-x="dlcur">↓ DOWNLOAD PRESET</button>' : ""}</div>
    <div class="ml-hd" style="margin-top:18px"><b>HISTORY</b><span class="ml-n">LAST 30 POSTS</span></div>
    ${hist.length ? `<table class="ml-h"><tbody>${hist.map((h) => `<tr><td>${esc(ukTime(h.atISO))}</td><td>${esc(h.byName || "—")}</td><td>${h.count || 0} MODS · ${h.first ? "FIRST LIST" : `<span style="color:#22e07a">+${h.added || 0}</span> <span style="color:#ff4d4d">−${h.removed || 0}</span>`}</td>
      <td style="text-align:right;white-space:nowrap">${h.jumpUrl ? `<a href="${esc(h.jumpUrl)}" target="_blank" rel="noopener">DISCORD ↗</a> ` : ""}<button class="b" data-dl="${esc(h.id)}">↓ FILE</button></td></tr>`).join("")}</tbody></table>` : '<p class="ml-n">NO HISTORY YET — IT STARTS WITH THE NEXT POST.</p>'}</div></div>`;
}

async function read(file) {
  if (!file) return;
  if (!/\.html?$/i.test(file.name) || file.size > 2_000_000) return notify("PICK THE ARMA 3 LAUNCHER PRESET (.HTML, UNDER 2 MB)", 1);
  const p = parsePreset(await file.text());
  if (!p.mods.length) return notify("NO MODS FOUND — IS THIS AN ARMA 3 LAUNCHER PRESET?", 1);
  next = p; fileName = file.name; showAll = false;
  draw();
}
async function post() {
  const d = diff();
  if (!(await ask({ kind: "ok", title: `POST ${next.mods.length} MODS?`, body: d ? `🆕 ${d.added.length} added · 🗑 ${d.removed.length} removed. Cortana posts it in the Aux Mod channel.` : "Cortana posts it in the Aux Mod channel.", go: "POST", cancel: "CANCEL" }))) return;
  busy = true; draw();
  try {
    const r = await cortanaJob("modlist.post", { mods: next.mods, presetName: next.presetName, note: note.trim(), ping: ping && pingSet }, { ms: 30000 });
    notify(r ? "✓ MODLIST POSTED" : "◷ CORTANA IS OFFLINE — POSTED WHEN IT'S BACK", !r);
    if (r) { next = null; note = ""; fileName = ""; }
  } catch (e) { notify("FAILED: " + e.message, 1); }
  busy = false; draw();
  setTimeout(loadExtra, 1500);
}

function wire() {
  root.addEventListener("change", (e) => { if (e.target.id === "mlFile") { read(e.target.files[0]); e.target.value = ""; } });
  root.addEventListener("input", (e) => {
    if (e.target.id === "mlNote") { note = e.target.value; const c = root.querySelector("#mlCnt"); if (c) c.textContent = `${note.length} / 1500`; const pv = root.querySelector("#mlPrev"); if (pv) pv.innerHTML = previewHtml(diff()); }
    if (e.target.id === "mlPing") { ping = e.target.checked; const pv = root.querySelector("#mlPrev"); if (pv) pv.innerHTML = previewHtml(diff()); }
  });
  root.addEventListener("keydown", (e) => { if (e.target.id === "mlDrop" && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); root.querySelector("#mlFile").click(); } });
  root.addEventListener("dragover", (e) => { const d = e.target.closest("#mlDrop"); if (d) { e.preventDefault(); d.classList.add("over"); } });
  root.addEventListener("dragleave", (e) => e.target.closest("#mlDrop")?.classList.remove("over"));
  root.addEventListener("drop", (e) => { const d = e.target.closest("#mlDrop"); if (!d) return; e.preventDefault(); d.classList.remove("over"); read(e.dataTransfer.files[0]); });
  root.addEventListener("click", (e) => {
    const b = e.target.closest("[data-x]"); if (!b) return;
    if (b.dataset.x === "post") post();
    if (b.dataset.x === "all") { showAll = !showAll; draw(); }
    if (b.dataset.x === "clear") { next = null; fileName = ""; draw(); }
    if (b.dataset.x === "dlcur" && cur?.mods) downloadPreset(cur.presetName || "505th Modlist", cur.mods);
  });
  root.addEventListener("click", async (e) => {
    const b = e.target.closest("[data-dl]"); if (!b) return;
    const h = (await getDoc(doc(db, "modlist_history", b.dataset.dl)).catch(() => null))?.data?.();
    if (!h?.mods?.length) return notify("THAT FILE ISN'T AVAILABLE", 1);
    downloadPreset(h.presetName || "505th Modlist", h.mods);
  });
}

const CSS = `
#modlistV2 .ml-sub{color:#6f8a96;font:11px monospace;letter-spacing:1.5px;margin:-6px 0 14px}
#modlistV2 .ml-g{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:16px;align-items:start}
#modlistV2 .ml-card{background:rgba(0,0,0,.25);border:1px solid rgba(0,217,255,.18);padding:14px 16px}
#modlistV2 .ml-drop{display:block;border:1px dashed #00D9FF;padding:24px;text-align:center;font:12px monospace;letter-spacing:1px;cursor:pointer}#modlistV2 .ml-drop small{color:#6f8a96}#modlistV2 .ml-drop.over,#modlistV2 .ml-drop:focus-visible{background:rgba(0,217,255,.08);outline:none}
#modlistV2 .ml-ok{color:#22e07a;font:700 12px monospace;letter-spacing:1px;margin-top:10px}
#modlistV2 .ml-2{display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-top:10px}
#modlistV2 .ml-box{border:1px solid;padding:8px 10px;max-height:180px;overflow:auto}#modlistV2 .ml-box.ad{border-color:rgba(34,224,122,.4)}#modlistV2 .ml-box.rm{border-color:rgba(255,77,77,.4)}
#modlistV2 .ml-box b{font:700 11px monospace;letter-spacing:1px}#modlistV2 .ml-box.ad b{color:#22e07a}#modlistV2 .ml-box.rm b{color:#ff4d4d}#modlistV2 .ml-box ul{margin:6px 0 0;padding-left:16px;font-size:13px}#modlistV2 .ml-box p{margin:6px 0 0;color:#6f8a96}
#modlistV2 .lbl{display:block;font:11px monospace;letter-spacing:1.5px;color:#6f8a96;margin:12px 0 6px}
#modlistV2 .ml-n{color:#6f8a96;font:10px monospace;letter-spacing:1px}#modlistV2 .ml-n a{color:#00D9FF}
#modlistV2 .ml-ft{display:flex;justify-content:space-between;align-items:center;gap:10px;margin-top:12px}
#modlistV2 .ml-hd{display:flex;justify-content:space-between;align-items:baseline;gap:10px;flex-wrap:wrap;margin-bottom:8px}#modlistV2 .ml-hd b{font:700 12px monospace;letter-spacing:2px}
#modlistV2 .ml-list{list-style:none;margin:0 0 10px;padding:0;columns:2;column-gap:18px;font-size:13px}#modlistV2 .ml-list li{break-inside:avoid;padding:3px 0;display:flex;gap:8px}#modlistV2 .ml-list .n{color:#6f8a96;font:11px monospace}#modlistV2 .ml-list a{color:#cfe9f2;text-decoration:none}#modlistV2 .ml-list a:hover{color:#00D9FF;text-decoration:underline}#modlistV2 .ml-list li.new a{color:#22e07a}#modlistV2 .ml-list li.new a:after{content:" NEW";font:9px monospace;color:#22e07a}
#modlistV2 .ml-st{display:grid;grid-template-columns:repeat(4,1fr);gap:10px;margin-bottom:14px}#modlistV2 .ml-st>div{background:rgba(0,0,0,.25);border:1px solid rgba(0,217,255,.18);padding:10px 12px}
#modlistV2 .ml-st b{display:block;font:700 22px Rajdhani,sans-serif;color:#fff}#modlistV2 .ml-st b.sm{font-size:15px;padding-top:6px}#modlistV2 .ml-st span{font:9.5px monospace;letter-spacing:1.5px;color:#6f8a96}
#modlistV2 .ml-pr{display:flex;justify-content:space-between;align-items:center;margin-top:6px;font:11px monospace;letter-spacing:1px}#modlistV2 .ml-pr input{vertical-align:middle;margin-right:6px}
#modlistV2 .ml-dc{background:#2b2d31;border-left:4px solid #9cbf4a;border-radius:6px;padding:10px 12px;font:13.5px sans-serif;color:#dbdee1}#modlistV2 .ml-dc b{color:#fff}#modlistV2 .ml-dc p{margin:6px 0;white-space:pre-wrap}
#modlistV2 .ml-dc .pg{color:#c9cdfb;margin-bottom:3px}#modlistV2 .ml-dc .df{margin-top:6px;font-size:12.5px}#modlistV2 .ml-dc small{color:#b5bac1}#modlistV2 .ml-dc .fl{display:inline-block;margin-top:8px;background:#1e1f22;padding:5px 9px;border-radius:4px;font-size:12.5px}#modlistV2 .ml-dc .sub{display:block;margin-top:3px;font-size:11px;color:#949ba4}
#modlistV2 .ml-h{width:100%;border-collapse:collapse;font:11.5px monospace}#modlistV2 .ml-h td{padding:6px 4px;border-bottom:1px solid rgba(0,217,255,.1)}#modlistV2 .ml-h a{color:#00D9FF;text-decoration:none;margin-right:6px}
@media(max-width:1000px){#modlistV2 .ml-g{grid-template-columns:1fr}#modlistV2 .ml-list{columns:1}}
`;

onReady(() => {
  addCss("modlist-v2", CSS);
  onAccess((me) => { acc = me?.access || {}; if (root) draw(); });
  root = mountPanel("panel-modlist", "modlistV2", () => {
    void loadExtra();
    if (!unsub) unsub = onSnapshot(doc(db, "bot_state", "modlist"), (s) => { cur = s.exists() ? s.data() : null; if (!busy && !root.contains(document.activeElement)) draw(); }, () => {});
    draw();
  });
  if (root) wire();
});
