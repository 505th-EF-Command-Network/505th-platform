/**
 * MENU v2 (approved mock 2026-11-09): DISCORD · WORKSPACE · SECURITY · COMMAND.
 * - Replaces PUBLIC COMMS, DISCORD & NETWORK and AUDIT LOG groups.
 *   Their existing links are MOVED (not rebuilt) so the original editors keep working.
 * - Creates the empty panels for the new pages (each page fills its own panel).
 * - Shows / hides every link from the access grid (/api/terminal/access).
 *   The server enforces the same grid on every read and write.
 * Must load BEFORE the other terminal-panels modules.
 */
import { addCss, onReady } from "./_common.js";

/** access key → existing panel ids it opens. */
const PANEL_KEYS = {
  "panel-register": "bct", "panel-active": "pers", "panel-roster": "roster", "panel-unitcards": "oob", "panel-recruit-source": "rstat", "panel-promote": "promote",
  "panel-attendance": "att", "panel-att-history": "att", "panel-aar": "aar", "panel-gallery": "media", "panel-videos": "media",
  "panel-comms-library": "web", "panel-page-home": "web", "panel-page-505th": "web", "panel-page-alpha": "web", "panel-page-stalker": "web", "panel-page-corpsman": "web", "panel-page-54th": "web",
  "panel-audit-manpower": "audit", "panel-audit-battalion": "audit", "panel-audit-comms": "audit", "panel-audit-discord": "audit",
  "panel-discord": "set", "panel-webhooks": "set", "panel-discord-tracking": "set",
  // new pages
  "panel-tickets": "tk", "panel-events": "ev", "panel-send": "send", "panel-quick": "qu", "panel-info": "info", "panel-mod": "modw",
  "panel-projects": "proj", "panel-roadmap": "road", "panel-notes": "notes",
  "panel-officers": "om", "panel-network": "net", "panel-hubaccess": "hubacc",
  "panel-bot": "bot", "panel-overall": "ovr", "panel-lockdown": "modk", "panel-cortana-status": "set", "panel-discord-sync": "set",
  "panel-auditv2": "audit", "panel-website": "web",
  "panel-cmd-status": "cmd_status", "panel-cmd-sitrep": "cmd_sitrep", "panel-cmd-staff": "cmd_staff", "panel-cmd-promote": "cmd_promote", "panel-cmd-suspend": "cmd_suspend", "panel-cmd-settings": "set", "panel-cmd-cortana": "set", "panel-modlist": "set", "panel-auxmod": "bot", "panel-cmd-rolesync": "set",
};

/** New pages that need Cortana v2 to reach Discord. Shown as "waiting for Cortana v2" for now. */
const NEEDS_CORTANA = {
  "panel-lockdown": ["DISCORD LOCKDOWN", "Lock channels, slow mode or pause invites during a raid — Cortana saves and restores each channel's settings. Design approved 16 Nov."],
  "panel-cortana-status": ["CORTANA STATUS", "Cortana's health at a glance. Design approved 16 Nov."],
  "panel-discord-sync": ["DISCORD SYNC", "Re-sync channels, roles and members with Discord. Design approved 16 Nov."],
};

/* Side menu reorganised (approved mock 2026-11-16) — same menu as the Hub. MANPOWER and EVENTS are the original groups;
   Recruitment Stats moves to STATUS, Gallery + Videos move to WORKSPACE, and INTEL ARCHIVE is removed (buildMenu). */
const GROUPS = [
  // 19 Nov: COMMS → TOOLS (Tickets, Moderation, After Action Reports) — same as the Hub. Send Message → CORTANA COMMAND (until it merges with Quick Post).
  { id: "nav-comms", icon: "&#9874;", label: "TOOLS", tip: "Tickets, moderation and after action reports.", links: [
    ["panel-tickets", "&#127915; Tickets"], ["panel-mod", "&#9960; Moderation"], ["move", "panel-aar"]] },
  { id: "nav-discord", icon: "&#9672;", label: "CORTANA COMMAND", tip: "Posts in Discord, done by Cortana.", links: [
    ["panel-send", "&#128225; Transmission"], ["panel-info", "&#128204; Info Posts"], ["panel-modlist", "&#128230; Modlist"], ["panel-auxmod", "&#128295; Aux Mod Update"]] },
  { id: "nav-workspace", icon: "&#9636;", label: "WORKSPACE", tip: "Staff projects, shared notes, the public website pages and the gallery.", links: [
    ["panel-projects", "&#9783; Project Tracker"], ["panel-roadmap", "&#9670; Roadmap"], ["panel-notes", "&#9998; Notes"], ["panel-website", "&#8962; Website"], ["move", "panel-comms-library"], ["move", "panel-gallery"], ["move", "panel-videos"]] },
  { id: "nav-status", icon: "&#9673;", label: "STATUS", tip: "What the unit is doing, recruitment numbers and the health of every service.", links: [
    ["panel-cmd-status", "&#9672; Unit Status"], ["move", "panel-recruit-source"], ["panel-cmd-sitrep", "&#9993; SITREP"], ["panel-overall", "&#9679; Overall Status"]] },
  { id: "nav-command", icon: "&#9733;", label: "COMMAND CENTRE", tip: "Running the unit. Commander / Developer, plus anyone the Commander gives Command Access.", cls: "cmdg", links: [
    ["panel-cmd-home", "&#9733; Command Centre"],
    ["label", "STAFF"], ["panel-officers", "&#9733; Officer Management"], ["panel-cmd-staff", "&#9819; High Command Management"], ["panel-hubaccess", "&#128273; Hub Access"],
    ["label", "SYSTEM"], ["panel-bot", "&#9635; Bot Server"], ["panel-network", "&#9881; Cortana Settings"],
    ["label", "MODERATION"], ["panel-lockdown", "&#9940; Discord Lockdown"], ["panel-cmd-suspend", "&#9208; Suspensions"], ["panel-auditv2", "&#9741; Audit Log"],
    ["label", "SETTINGS"], ["panel-cortana-status", "&#9673; Cortana Status"], ["panel-cmd-cortana", "&#10022; Cortana Setup Wizard"], ["panel-discord-sync", "&#10227; Discord Sync"], ["panel-cmd-settings", "&#128279; Discord Link"], ["panel-cmd-rolesync", "&#8644; Discord Role Map"]] },
  { id: "nav-help", icon: "&#9432;", label: "HELP", tip: "What every page does, how-to steps and guided tours.", links: [["panel-help", "&#9432; Help &amp; Guided Tours"]] },
];

let me = null; // { uid, role, access }
export const access = () => me;
const listeners = [];
/** Run fn(me) once access is known (and again never). */
export function onAccess(fn) {
  if (!me) return void listeners.push(fn);
  try { fn(me); } catch (e) { console.error("onAccess listener failed", e); }
}

function buildMenu() {
  const side = document.getElementById("sidebar");
  const anchor = document.getElementById("nav-content");
  if (!side || !anchor) return;
  const old = ["nav-content", "nav-settings", "nav-auditlog"].map((id) => document.getElementById(id));
  const frag = document.createDocumentFragment();
  for (const g of GROUPS) {
    const item = document.createElement("div");
    item.className = "nav-item" + (g.cls ? " " + g.cls : "");
    item.id = g.id;
    item.innerHTML = `<div class="nav-header" onclick="toggleDropdown('${g.id}')"><span class="nav-icon">${g.icon}</span> ${g.label} <span class="arrow">&#9654;</span><div class="nav-tip"><div class="nav-tip-title">${g.label}</div><div class="nav-tip-body">${g.tip}</div></div></div><div class="sub-links"></div>`;
    const subs = item.querySelector(".sub-links");
    for (const [a, b] of g.links) {
      if (a === "label") {
        const l = document.createElement("div");
        l.className = "nv2-label";
        l.textContent = b;
        subs.appendChild(l);
      } else if (a === "move") {
        const link = side.querySelector(`[data-panel="${b}"]`);
        if (link) subs.appendChild(link);
      } else {
        const l = document.createElement("div");
        l.className = "sub-link";
        l.dataset.panel = a;
        l.innerHTML = b;
        l.setAttribute("onclick", `showPanel('${a}')`);
        subs.appendChild(l);
      }
    }
    frag.appendChild(item);
  }
  // Divider before COMMAND, like the original layout.
  const hr = document.createElement("hr");
  hr.className = "sidebar-divider";
  hr.id = "nv2-cmd-hr";
  frag.insertBefore(hr, frag.querySelector("#nav-command"));
  anchor.parentNode.insertBefore(frag, anchor);
  for (const o of old) o?.remove();
  // 19 Nov renames (same as the Hub): Battalion Roster → Member List, Order of Battle → Company Roster.
  for (const [id, label] of [["panel-roster", "&#9776; Member List"], ["panel-unitcards", "&#9638; Company Roster"]]) {
    const l = document.querySelector(`#sidebar .sub-link[data-panel="${id}"]`);
    if (l) { const badge = l.querySelector("span"); l.innerHTML = label; if (badge) l.appendChild(badge); }
  }
  // 19 Nov fix: the Events page (create / manage events) lost its menu link in the reorganise — same place as the Hub (bottom of EVENTS, "Create Events").
  const evSubs = document.querySelector("#nav-aar .sub-links");
  if (evSubs && !evSubs.querySelector('[data-panel="panel-events"]')) {
    const l = document.createElement("div");
    l.className = "sub-link"; l.dataset.panel = "panel-events"; l.innerHTML = "&#9873; Create Events";
    l.addEventListener("click", () => window.showPanel?.("panel-events"));
    evSubs.append(l);
  }
  // INTEL ARCHIVE is empty now (Gallery + Videos moved to WORKSPACE) — remove the group.
  const media = document.getElementById("nav-media");
  if (media && !media.querySelector(".sub-link")) media.remove();
  // The old Command Panel popup is replaced by the COMMAND pages: keep its button (original code uses it) but never show it.
  const cmdBtn = document.getElementById("nav-commander-btn");
  if (cmdBtn) addCss("nv2-cmdbtn-hide", "#nav-commander-btn{display:none!important}");
  // Old links that are replaced by v2 pages (their panels stay for the original code).
  ["panel-page-home", "panel-page-505th", "panel-page-alpha", "panel-page-stalker", "panel-page-corpsman", "panel-page-54th",
   "panel-audit-manpower", "panel-audit-battalion", "panel-audit-comms", "panel-audit-discord", "panel-discord", "panel-webhooks", "panel-discord-tracking"]
    .forEach((id) => side.querySelector(`[data-panel="${id}"]`)?.remove());
  // Removing the old groups leaves dividers back to back — keep one.
  [...side.children].forEach((el) => {
    if (el.tagName === "HR" && el.id !== "nv2-cmd-hr" && el.previousElementSibling?.tagName === "HR") el.remove();
  });
}

function buildPanels() {
  const main = document.querySelector(".main-content");
  if (!main) return;
  for (const id of ["panel-alerts", "panel-tickets", "panel-events", "panel-send", "panel-quick", "panel-info", "panel-mod", "panel-projects", "panel-roadmap", "panel-notes", "panel-officers", "panel-network",
    "panel-bot", "panel-overall", "panel-auditv2", "panel-website", "panel-cmd-home", "panel-cmd-access", "panel-hubaccess", "panel-cmd-status", "panel-cmd-sitrep", "panel-cmd-staff", "panel-cmd-promote", "panel-cmd-suspend", "panel-cmd-settings", "panel-cmd-cortana", "panel-modlist", "panel-auxmod", "panel-cmd-rolesync", "panel-help", "panel-lockdown", "panel-cortana-status", "panel-discord-sync"]) {
    if (document.getElementById(id)) continue;
    const p = document.createElement("div");
    p.className = "panel hidden";
    p.id = id;
    if (NEEDS_CORTANA[id]) {
      const [t, d] = NEEDS_CORTANA[id];
      p.innerHTML = `<div class="panel-title">${t}</div><div class="nv2-wait"><b>◷ WAITING FOR CORTANA v2</b><p>${d}</p><p>This page talks to Discord through Cortana. It will go live when Cortana v2 is built (same tested code as RCD Guardian). The design is approved.</p></div>`;
    }
    main.appendChild(p);
  }
  const deny = document.createElement("div");
  deny.className = "panel hidden";
  deny.id = "panel-noaccess";
  deny.innerHTML = '<div class="panel-title">NO ACCESS</div><div class="nv2-wait"><b>🔒 YOU DON\'T HAVE ACCESS TO THIS PAGE</b><p>Ask a Staff NCO or above to give you access in Security → Officer Management.</p></div>';
  main.appendChild(deny);
}

function applyAccess() {
  if (!me) return;
  const a = me.access;
  document.querySelectorAll("#sidebar .sub-link[data-panel]").forEach((l) => {
    const k = PANEL_KEYS[l.dataset.panel];
    if (k) l.style.display = a[k] ? "" : "none";
  });
  // Command Centre home: any Command part. Command Access: Commander / Developer only.
  const CMD = ["cmd_status", "cmd_sitrep", "cmd_staff", "cmd_promote", "cmd_suspend", "ovr", "bot", "set"];
  const home = document.querySelector('#sidebar [data-panel="panel-cmd-home"]');
  if (home) home.style.display = CMD.some((k) => a[k]) ? "" : "none";
  const ca = document.querySelector('#sidebar [data-panel="panel-cmd-access"]');
  if (ca) ca.style.display = ["commander", "developer"].includes(me.role) ? "" : "none";
  // Moderation link: either moderation level.
  const mod = document.querySelector('#sidebar [data-panel="panel-mod"]');
  if (mod) mod.style.display = a.modw || a.modk ? "" : "none";
  // A group (or a label) shows only if something under it shows.
  document.querySelectorAll("#sidebar .nav-item").forEach((g) => {
    const links = [...g.querySelectorAll(".sub-link")];
    if (links.length) g.style.display = links.some((l) => l.style.display !== "none") ? "" : "none";
    let label = null;
    for (const el of g.querySelectorAll(".sub-links > *")) {
      if (el.classList.contains("nv2-label")) {
        label = el;
        label.style.display = "none";
      } else if (label && el.style.display !== "none") label.style.display = "";
    }
  });
  const cmdHr = document.getElementById("nv2-cmd-hr");
  if (cmdHr) cmdHr.style.display = CMD.some((k) => a[k]) ? "" : "none";
}

async function loadAccess() {
  try {
    const r = await fetch("/api/terminal/access", { cache: "no-store" });
    if (!r.ok) throw new Error(String(r.status));
    me = (await r.json()).me;
  } catch (e) {
    console.warn("access load failed", e);
    return;
  }
  // No Notes access, but someone shared a note with you → show Notes (only those notes).
  if (!me.access.notes) {
    try {
      const j = await (await fetch("/api/terminal/notes", { cache: "no-store" })).json();
      if (j.notes?.length) me.access.notes = true;
    } catch {}
  }
  applyAccess();
  // One page's error must not stop the others getting access (2026-11-11 fix).
  listeners.splice(0).forEach((fn) => { try { fn(me); } catch (e) { console.error("onAccess listener failed", e); } });
  counts();
  openHash();
}

function wrapShowPanel() {
  const orig = window.showPanel;
  if (typeof orig !== "function" || orig.__v2) return;
  const wrapped = function (id) {
    const k = id === "panel-mod" ? null : PANEL_KEYS[id];
    const blocked = me && ((k && !me.access[k]) || (id === "panel-mod" && !(me.access.modw || me.access.modk)));
    orig.call(this, blocked ? "panel-noaccess" : id);
  };
  wrapped.__v2 = true;
  window.showPanel = wrapped;
}

/* ───────── numbers on the menu: unanswered project invites + notes shared with you ───────── */
function badge(panel, n) {
  const l = document.querySelector(`#sidebar .sub-link[data-panel="${panel}"]`);
  if (!l) return;
  let b = l.querySelector(".nv2-n");
  if (!n) return void b?.remove();
  if (!b) { b = document.createElement("span"); b.className = "nv2-n"; l.append(" ", b); }
  b.textContent = n > 9 ? "9+" : n;
  b.setAttribute("aria-label", `${n} new`);
}
let cntT = null;
function counts() {
  badge("panel-notes", window.__noteShares || 0);
  clearTimeout(cntT);
  cntT = setTimeout(async () => {
    if (!me?.access.proj || document.hidden) return;
    const r = await fetch("/api/terminal/projects?count=1", { cache: "no-store" }).then((x) => (x.ok ? x.json() : null)).catch(() => null);
    if (!r) return;
    badge("panel-projects", r.invites || 0);
    window.dispatchEvent(new CustomEvent("invites:list", { detail: r.list || [] })); // → invite-card.js
  }, 800);
}

/** /terminal#panel-projects/<id> → open that page (and that project / note). Phone alerts use these links. */
let shown = false; // the original page has opened its Dashboard (it does that last, so a link must wait for it)
function openHash() {
  if (!me || !shown) return;
  const m = /^#(panel-[a-z0-9-]{1,40})(?:\/([A-Za-z0-9_-]{1,64}))?$/.exec(location.hash);
  if (!m) return;
  history.replaceState(null, "", location.pathname + location.search);
  if (m[1] === "panel-msg2" && window.openMessagesV2) return window.openMessagesV2();
  if (!document.getElementById(m[1])) return;
  window.showPanel?.(m[1]);
  const kind = { "panel-projects": "project", "panel-notes": "note" }[m[1]];
  if (kind && m[2]) window.dispatchEvent(new CustomEvent("ws:open", { detail: { kind, id: m[2] } }));
}

const CSS = `
#sidebar .nv2-n{display:inline-block;min-width:16px;padding:0 4px;border-radius:8px;background:#ff4d4d;color:#000;font-size:10px;line-height:16px;text-align:center;letter-spacing:0}
#sidebar .nv2-label{color:rgba(0,217,255,.7);font-size:8px;letter-spacing:2px;padding:8px 0 2px 8px}
#sidebar .nav-item.cmdg>.nav-header{color:#f59e0b}
#sidebar .nav-item.cmdg .nv2-label{color:rgba(245,158,11,.65)}
.nv2-wait{border:1px solid rgba(0,217,255,.18);border-left:3px solid #f59e0b;background:rgba(245,158,11,.04);padding:18px 20px;margin-top:16px;font-family:'Share Tech Mono',monospace;color:#c6d0da;font-size:12px;line-height:1.7;max-width:760px}
.nv2-wait b{color:#f59e0b;letter-spacing:2px;font-size:12px}.nv2-wait p{margin:8px 0 0}
`;

// Build synchronously so the page modules loaded after this one can mount into the new panels.
buildMenu();
buildPanels();
addCss("navV2", CSS);
onReady(() => {
  wrapShowPanel();
  loadAccess();
  addEventListener("bell:unread", counts);
  addEventListener("ws:counts", counts);
  document.addEventListener("visibilitychange", () => { if (!document.hidden && me) counts(); });
  addEventListener("hashchange", openHash);
  // The original page applies its own role visibility after sign-in; re-apply ours after it.
  addEventListener("terminal:ready", () => {
    wrapShowPanel();
    applyAccess();
    setTimeout(() => { shown = true; openHash(); }, 0);
  });
});
