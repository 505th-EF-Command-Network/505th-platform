/**
 * CORTANA COMMAND → AUX MOD UPDATE (approved mock 2026-12-23) — website Terminal. Same data + rules as the Hub (lib/auxmod/core.ts).
 * Write the changes → live preview → Cortana posts the card in #mod-updates (no ping) and a short notice in #announcements (ping, 24 h).
 * HISTORY → Edit post changes the same Discord message and never pings.
 * The text helpers here only draw the preview. The server checks everything again (lib/auxmod/post-core.ts).
 */
import { onAccess } from "./nav-v2.js";
import { addCss, ask, esc, mountPanel, notify, onReady } from "./_common.js";
import { ukTime } from "./discord-common.js";

const API = "/api/terminal/auxmod", ROOT = "auxmodV1";
const SEC = [["added", "Added", "#22e07a"], ["changed", "Changed", "#00d9ff"], ["fixed", "Fixed", "#f59e0b"], ["removed", "Removed", "#ff7070"]];
const empty = () => ({ version: "", added: "", changed: "", fixed: "", removed: "" });
let root = null, acc = null, D = null, F = empty(), E = null, notice = true, ping = true, busy = false, error = "", run = 0;

const ver = () => F.version.replace(/\s+/g, " ").trim().replace(/^v(?:ersion)?[\s.:]*(?=\d)/i, "");
const lines = (t) => t.split(/\r?\n/).map((l) => l.trim().replace(/^(?:•\s*|[-*](?:\s+|$))/, "").trim()).filter(Boolean);
const secs = () => SEC.map(([k, n]) => [n, lines(F[k])]).filter(([, l]) => l.length);
const counts = () => secs().map(([n, l]) => `${l.length} ${n.toLowerCase()}`).join(" · ");
const total = () => `## Version ${ver()}\n-# ${counts()}`.length + secs().reduce((n, [s, l]) => n + `### ${s}\n${l.map((x) => `- ${x}`).join("\n")}`.length, 0) + 100;
const chan = () => `# ${D.channel.name || "mod-updates"}`, ann = () => `# ${D.announce?.name || "announcements"}`, role = () => (D.role ? `@${D.role.name || "Mod Updates"}` : "No ping");
const notices = () => !E && notice && !!D.announce?.ok, pings = () => notices() && ping && !!D.role;
const why = () => (!D.channel.ok ? `Cortana can't post in ${chan()}` : !ver() ? "Add a version." : !secs().length ? "Add at least one change." : total() > 4000 ? "Too long for one Discord post. Make it shorter." : "");
const goLabel = () => (busy ? "WAIT…" : E ? "SAVE EDIT" : pings() ? "POST + PING" : "POST");
const typed = () => !!E || Object.values(F).some((x) => x.trim());
const shown = () => !document.getElementById("panel-auxmod")?.classList.contains("hidden");

async function api(body) {
  const r = await fetch(API, { cache: "no-store", ...(body ? { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) } : {}) });
  const b = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(b.error || `Error ${r.status}`);
  return b;
}
async function load() {
  if (acc && !acc.bot) return draw();
  const n = ++run;
  try { const d = await api(); if (n !== run) return; D = d; error = ""; } catch (e) { if (n !== run) return; error = e.message; }
  draw();
}

function preview() {
  const s = secs();
  return `<div class="dc"><small># ${esc(D.channel.name || "mod-updates")} · no ping</small><div class="cd"><div class="bn"><img src="/images/logo.png" alt="505th logo"><div><i>505TH EXPEDITIONARY FORCE</i><b>AUX MOD UPDATE</b></div></div>
    <b class="vr">Version ${esc(ver() || "…")}</b><div class="ct">${esc(counts() || "No changes yet")}</div>
    ${s.map(([n, l]) => `<div class="sc"><b>${n}</b><ul>${l.map((x) => `<li>${esc(x)}</li>`).join("")}</ul></div>`).join("")}
    <div class="sc fo"><img src="/images/logo.png" alt="">505th Mod Team • date and time</div></div></div>
    ${notices() ? `<div class="dc"><small>${esc(ann())} · ${pings() ? "with ping" : "no ping"}</small><b class="nt">Aux Mod Update V ${esc(ver() || "…")}</b><div>${pings() ? `<span class="mn">${esc(role())}</span> check` : "Check"} <span class="mn">${esc(chan())}</span> for full details.</div></div>` : ""}`;
}
/** Everything that changes while you type, without touching the text boxes (so the cursor stays). */
function live() {
  root.querySelector("#amPrev").innerHTML = preview();
  for (const [k] of SEC) root.querySelector(`[data-n="${k}"]`).textContent = `${F[k].length} / 1000`;
  const t = total(), el = root.querySelector("#amTot");
  el.textContent = `${t} / 4000`; el.classList.toggle("bad", t > 4000);
  root.querySelector("#amWhy").textContent = busy ? "Cortana is working…" : why();
  const b = root.querySelector('[data-x="go"]');
  b.textContent = goLabel(); b.disabled = busy || !!why();
  const p = root.querySelector("#amPing");
  if (p) { p.checked = pings(); p.disabled = busy || !notices() || !D.role; }
}
function draw() {
  if (!root) return;
  if (acc && !acc.bot) { root.innerHTML = '<div class="panel-title">AUX MOD UPDATE</div><div class="empty">Only Developer and Commander can post Aux Mod updates.</div>'; return; }
  if (!D) { root.innerHTML = `<div class="panel-title">AUX MOD UPDATE</div><div class="empty">${error ? "⚠ " + esc(error) : "LOADING…"}</div>`; return; }
  const at = document.activeElement, keep = root.contains(at) && at.id ? [at.id, at.selectionStart, at.selectionEnd] : null, dis = busy ? "disabled" : "";
  root.innerHTML = `<div class="panel-title">AUX MOD UPDATE</div><p class="su">Write the changes, check the preview, Cortana posts it. Same data as the Hub.</p>
  <div class="pl"><div><small>POSTS IN</small><b>${esc(chan())}</b><small>${D.channel.ok ? esc(D.channel.id) : '<span class="bad">Cortana can\'t post there</span>'}</small></div>
    <div><small>PINGS IN ${esc(ann())}</small><b style="color:#c9cdfb">${esc(role())}</b><small>${esc(D.role?.id || "Off in Cortana Setup")}</small></div>
    <div><small>CHANGE THESE IN</small><b>Cortana Setup Wizard</b><small>Aux Mod Updates + Announcements</small></div></div>
  <div class="gr"><section class="bx"><h3>${E ? `EDIT POST · V ${esc(E.post.version)}` : "NEW UPDATE"}</h3>
    <label for="amV">VERSION</label><input id="amV" data-f="version" maxlength="40" placeholder="2.26.0.0" value="${esc(F.version)}" ${dis}>
    ${SEC.map(([k, n, c]) => `<div class="lb"><label for="am-${k}" style="color:${c}">${n.toUpperCase()}</label><span data-n="${k}"></span></div><textarea id="am-${k}" data-f="${k}" rows="4" maxlength="1000" placeholder="One change per line" ${dis}>${esc(F[k])}</textarea>`).join("")}
    <div class="lb tot"><span>WHOLE POST</span><span id="amTot"></span></div></section>
  <div><section class="bx"><h3>DISCORD PREVIEW</h3><div id="amPrev"></div>
    ${E ? "" : `<label class="ck"><input type="checkbox" id="amNotice" ${notices() ? "checked" : ""} ${busy || !D.announce?.ok ? "disabled" : ""}> Notice in ${esc(ann())} (deleted after 24 h)</label>
      <label class="ck"><input type="checkbox" id="amPing"> ${D.role ? `Ping ${esc(role())} in the notice` : "Ping (no ping role in the Cortana Setup Wizard)"}</label>
      ${D.announce?.ok ? "" : `<p class="wn">⚠ ${D.announce ? `Cortana can't post in ${esc(ann())}.` : "No announcements channel set in the Cortana Setup Wizard."}</p>`}`}
    <div class="ft"><span id="amWhy" role="status" class="wn"></span>${E ? `<button class="b" data-x="cancel" ${dis}>CANCEL</button>` : ""}<button class="b gold" data-x="go"></button></div></section>
  <section class="bx"><h3>HISTORY</h3>${D.posts.length ? D.posts.map((p) => `<div class="hs"><div><b>V ${esc(p.version)}</b><small>${esc(ukTime(p.atISO))} UK · ${esc(p.byName || "—")}${p.editedByName ? ` · edited by ${esc(p.editedByName)}` : ""}</small></div>
      ${p.jumpUrl ? `<a href="${esc(p.jumpUrl)}" target="_blank" rel="noopener">Discord ↗</a>` : ""}<button class="b" data-x="edit" data-k="${esc(p.id)}" ${dis}>✎ EDIT POST</button></div>`).join("") + "<small>Edit changes the same Discord message. It never pings.</small>" : "<small>No posts yet. Older posts from before this page can't be edited here.</small>"}</section></div></div>`;
  live();
  if (keep) { const el = document.getElementById(keep[0]); el?.focus(); try { if (keep[1] != null) el.setSelectionRange(keep[1], keep[2]); } catch {} }
}

const closeEdit = () => { if (E) F = E.draft; E = null; };
async function go() {
  if (busy || why()) return;
  const body = E ? `Cortana changes the card in ${chan()}. Nobody is pinged.` : `Cortana posts the card in ${chan()}.${notices() ? ` A short notice goes in ${ann()}${pings() ? ` and pings everyone with the ${role()} role.` : ", without a ping."}` : " Nobody is pinged."}`;
  const req = E ? { action: "edit", id: E.post.id, seen: E.post.seen, form: { ...F } } : { action: "post", form: { ...F }, notice: notices(), ping: pings() };
  if (!(await ask({ kind: pings() ? "warn" : "ok", title: E ? "SAVE THIS EDIT?" : `POST V ${ver()}?`, body, go: goLabel() }))) return;
  busy = true; draw();
  try {
    const r = await api(req);
    notify((r.warn ? "⚠ " : "✓ ") + r.msg, r.warn);
    if (!r.waiting) { if (E) closeEdit(); else F = empty(); }
  } catch (e) { notify("⚠ " + e.message, 1); } // your text stays
  busy = false;
  await load();
}

const R = `#${ROOT}`;
const CSS = `
${R} .su{margin:-6px 0 14px;color:#9aa8b6;font-size:12px}${R} small{font-size:12px;color:#9aa8b6}${R} .bad{color:#ff7070}
${R} .pl{display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:10px;margin-bottom:16px}${R} .pl>div{border:1px solid rgba(255,255,255,.1);background:#070a0f;padding:10px 14px}${R} .pl b{display:block;font-weight:400;font-size:17px;color:#fff}
${R} .gr{display:grid;grid-template-columns:minmax(0,1.2fr) minmax(0,1fr);gap:16px;align-items:start}${R} .bx{border:1px solid rgba(0,217,255,.18);background:#0b0f15;padding:16px;margin-bottom:16px}
${R} h3{margin:0 0 12px;font:400 12px 'Share Tech Mono',monospace;letter-spacing:3px;color:#9cbf4a}${R} .bx label{font-size:12px;letter-spacing:1.5px;color:#9aa8b6}
${R} .bx>input,${R} textarea{display:block;width:100%;margin:4px 0 12px;padding:9px 10px;border:1px solid rgba(255,255,255,.15);background:#070a0f;color:#fff;font:14px/1.45 'Share Tech Mono',monospace;outline:0}${R} textarea{resize:vertical}${R} .bx>input:focus,${R} textarea:focus{border-color:#00D9FF}${R} ::placeholder{color:#7d8a99}
${R} .lb{display:flex;justify-content:space-between;font-size:12px;color:#9aa8b6}${R} .tot{border-top:1px solid rgba(255,255,255,.1);padding-top:10px}
${R} .bx .ck{display:flex;align-items:center;gap:9px;min-height:32px;font-size:13px;letter-spacing:0;color:#d6dde6}${R} .ck input{width:17px;height:17px;accent-color:#9cbf4a}${R} .wn{margin:4px 0;font-size:13px;color:#f59e0b}
${R} .ft{display:flex;flex-wrap:wrap;align-items:center;gap:10px;margin-top:10px}${R} .ft .wn{flex:1 1 140px}${R} .bx .b{min-height:38px;font-size:12.5px}
${R} .hs{display:flex;flex-wrap:wrap;align-items:center;gap:10px;border-top:1px solid rgba(255,255,255,.1);padding:10px 0}${R} .hs>div{flex:1 1 150px}${R} .hs b{font-weight:400;color:#fff}${R} .hs small{display:block}${R} .hs a{color:#00D9FF;font-size:12px}
${R} .dc{background:#313338;border-radius:6px;padding:14px;margin-bottom:10px;font:14px/1.4 'Segoe UI',system-ui,sans-serif;color:#dbdee1;overflow-wrap:anywhere}${R} .dc>small{display:block;margin-bottom:6px;color:#b5bac1}${R} .dc b{color:#fff}${R} .nt{display:block;font-size:18px}${R} .mn{background:rgba(88,101,242,.3);color:#c9cdfb;border-radius:3px;padding:0 3px}
${R} .cd{border:1px solid #3f4147;border-left:4px solid #00d9ff;border-radius:8px;background:#2b2d31;padding:12px 14px}${R} .bn{display:flex;align-items:center;gap:12px;padding:8px 14px;border:1px solid rgba(0,217,255,.35);border-radius:6px;background:#071019;font-family:Rajdhani,sans-serif}${R} .bn img{width:58px;height:58px}${R} .bn i{display:block;font:700 12px Rajdhani,sans-serif;letter-spacing:2px;color:#c9a227}${R} .bn b{font-size:25px;line-height:1.1;letter-spacing:2px;color:#00d9ff}
${R} .vr{display:block;margin-top:10px;font-size:20px}${R} .ct{font-size:13px;color:#b5bac1}${R} .sc{margin-top:10px;padding-top:10px;border-top:1px solid #4a4d55}${R} .sc b{font-size:15px}${R} .sc ul{margin:2px 0 0;padding-left:20px}${R} .fo{display:flex;align-items:center;gap:7px;font-size:12px;color:#b5bac1}${R} .fo img{width:18px;height:18px}
@media(max-width:1000px){${R} .gr{grid-template-columns:minmax(0,1fr)}}
`;

onReady(() => {
  onAccess((me) => { acc = me?.access || {}; if (shown()) load(); });
  root = mountPanel("panel-auxmod", ROOT, () => load());
  if (!root) return;
  addCss(ROOT, CSS);
  root.addEventListener("input", (e) => { const k = e.target.dataset?.f; if (k) { F[k] = e.target.value; live(); } });
  root.addEventListener("change", (e) => {
    if (e.target.id === "amNotice") { notice = e.target.checked; live(); }
    if (e.target.id === "amPing") { ping = e.target.checked; live(); }
  });
  root.addEventListener("click", (e) => {
    const b = e.target.closest("[data-x]"); if (!b || busy) return;
    if (b.dataset.x === "go") go();
    if (b.dataset.x === "cancel") { closeEdit(); draw(); }
    if (b.dataset.x === "edit") {
      const p = D.posts.find((x) => x.id === b.dataset.k); if (!p) return;
      E = { post: p, draft: E ? E.draft : F };
      F = { version: p.version, added: p.added, changed: p.changed, fixed: p.fixed, removed: p.removed };
      draw(); root.querySelector("#amV").focus();
    }
  });
  let t = null;
  window.addEventListener("terminal-live", (e) => { if (["auxmod_posts", "settings", "discord_channels", "discord_roles"].includes(e.detail)) { clearTimeout(t); t = setTimeout(() => { if (shown() && !busy) load(); }, 500); } });
  addEventListener("beforeunload", (e) => { if (typed()) e.preventDefault(); });
  draw();
});
