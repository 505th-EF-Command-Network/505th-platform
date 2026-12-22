import { useCallback, useEffect, useRef, useState } from "react";
import type { AlertCentreData, AlertRow, AppSettings, NotifyEvent } from "../../../preload/api";
import { alertPage, openAlert, openProject } from "../openItem";
import { fire } from "../settings";

/**
 * ALERT CENTRE (approved mock 2026-12-22) — every alert in 3 levels:
 *   Needs an answer (invites, tickets, recruits: stays until it is answered) · For you (clears when you open it) · Good to know (joined by kind).
 * Right side: where each level reaches you. It sets the same switches as Settings → Notifications (Hub) and Profile → Phone & Sounds (phone),
 * for all alert kinds of that level at once.
 */
type LevelId = "ask" | "you" | "fyi";
const LEVELS: { id: LevelId; name: string; info: string; color: string; hub: NotifyEvent[]; phone: string[] }[] = [
  { id: "ask", name: "Needs an answer", info: "Stays here until it is answered", color: "#f59e0b", hub: ["invite", "ticket", "bct"], phone: ["invite", "ticket", "bct"] },
  { id: "you", name: "For you", info: "Clears when you open it", color: "#00d9ff", hub: ["message", "tag", "op", "project", "rank", "note"], phone: ["message", "tag", "op", "event", "project", "rank", "note"] },
  { id: "fyi", name: "Good to know", info: "Similar alerts are grouped in one line", color: "#9fb0c0", hub: ["net", "staff"], phone: ["net", "staff"] },
];
const ago = (iso: string) => { const t = Date.parse(iso); if (!t) return ""; const m = Math.round((Date.now() - t) / 60000); return m < 1 ? "just now" : m < 60 ? `${m} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} d ago`; };
const sub = (...x: string[]) => x.filter(Boolean).join(" · ");
const btn = "min-h-[40px] shrink-0 border px-4 py-1.5 text-[13px] hover:bg-white/5 disabled:opacity-45";

export function Alerts(p: { active: boolean; /** my saved settings are loaded (else a change would save the defaults over them) */ ready: boolean; s: AppSettings; onChange: (s: AppSettings) => void; onPage: (id: string) => void; onRead: () => void }) {
  const [d, setD] = useState<AlertCentreData | null>(null);
  const [err, setErr] = useState("");
  const [tab, setTab] = useState<"all" | LevelId>("all");
  const [open, setOpen] = useState<string | null>(null);
  const [old, setOld] = useState<{ items: AlertRow[]; next: string | null } | null>(null);
  const [busy, setBusy] = useState(false);
  const saving = useRef(false);
  const run = useRef(0);
  const main = useRef<HTMLElement>(null);
  const load = useCallback(async () => {
    const n = ++run.current;
    const r = await window.cn.hub.alertCentre().catch(() => ({ error: "This page needs an app restart" }));
    if (n !== run.current) return; // a newer answer is on its way
    if (!r || "error" in r) setErr(r?.error ?? "No answer from the app"); else { setD(r); setErr(""); }
  }, []);
  // Only while the page is open (hidden pages stay mounted).
  useEffect(() => {
    if (!p.active) return;
    void load();
    let t: ReturnType<typeof setTimeout> | undefined;
    const off = window.cn.net.onTopic((x) => { if (["notifications", "projects_v2", "tickets", "users"].includes(x)) { clearTimeout(t); t = setTimeout(() => void load(), 600); } });
    const vis = () => { if (!document.hidden) void load(); };
    document.addEventListener("visibilitychange", vis);
    return () => { off(); clearTimeout(t); document.removeEventListener("visibilitychange", vis); };
  }, [p.active, load]);

  const markRead = async (ids: string[]) => {
    if (!ids.length) return;
    const buttons = () => [...(main.current?.querySelectorAll<HTMLButtonElement>("section button:not(:disabled)") ?? [])];
    const at = buttons().indexOf(document.activeElement as HTMLButtonElement);
    setBusy(true);
    const r = await window.cn.hub.readAlerts({ ids });
    setBusy(false);
    if (r.error) { setErr(r.error); return; }
    setErr(""); setOld(null); p.onRead(); await load();
    // The row is gone: keep the keyboard on the button that took its place.
    if (at >= 0) requestAnimationFrame(() => { const f = document.activeElement; if (f && f !== document.body && !(f as HTMLButtonElement).disabled) return; const b = buttons(); (b[Math.min(at, b.length - 1)] ?? main.current?.querySelector<HTMLButtonElement>("button[aria-pressed=true]"))?.focus({ preventScroll: true }); });
  };
  const openRow = (a: AlertRow) => { if (!a.read) void markRead([a.id]); openAlert(a, p.onPage); };
  const earlier = async () => {
    setBusy(true);
    const r = await window.cn.hub.earlierAlerts(old?.next ?? "").catch(() => ({ error: "Could not load older alerts" }));
    setBusy(false);
    if ("error" in r) { setErr(r.error); return; }
    setOld((o) => ({ items: [...(o?.items ?? []), ...r.items], next: r.next }));
  };
  const setPhone = async (kinds: string[], on: boolean) => {
    if (!d || saving.current) return;
    const was = d.phone.ev, ev = Object.fromEntries(kinds.map((k) => [k, on]));
    setD({ ...d, phone: { ...d.phone, ev: { ...was, ...ev } } });
    saving.current = true;
    const r = await window.cn.hub.readAlerts({ phoneEv: ev }).catch(() => ({ error: "No answer from the app" }));
    saving.current = false;
    run.current++; // an answer that was already on its way still has the old switches
    const bad = "error" in r ? r.error : undefined;
    if (bad) setD((x) => (x ? { ...x, phone: { ...x.phone, ev: { ...x.phone.ev, ...Object.fromEntries(kinds.map((k) => [k, was[k]!])) } } } : x));
    await load();
    if (bad) setErr("Phone setting not saved: " + bad);
  };

  if (!d) return <main className="grid min-w-0 flex-1 place-items-center p-6 text-center text-[14px] text-dim">{err ? <div><p className="text-bad">⚠ {err}</p><button type="button" onClick={() => void load()} className={`${btn} border-cyan text-cyan`}>Try again</button></div> : "Loading…"}</main>;

  const row = (a: AlertRow, c: string, small = false) => <div key={a.id} className={`flex flex-wrap items-center gap-3 border-t border-white/[.07] ${small ? "bg-black/20 py-2 pl-8 pr-4" : "px-4 py-3"}`}>
    <div className="min-w-0 flex-[1_1_260px]"><b className={`block break-words text-[15px] font-normal ${a.read ? "text-[#aeb9c4]" : "text-white"}`}>{a.title}</b><small className="block break-words text-[13px] text-[#aebdcc]">{sub(a.body, ago(a.at))}</small></div>
    {alertPage(a) ? <button type="button" onClick={() => openRow(a)} className={btn} style={{ borderColor: c, color: c }}>Open</button> : !a.read && <button type="button" disabled={busy} onClick={() => void markRead([a.id])} className={btn} style={{ borderColor: c, color: c }}>OK</button>}</div>;
  const count = { ask: d.ask.length, you: d.you.length, fyi: d.fyi.length };
  const ids = { ask: [] as string[], you: d.you.map((a) => a.id), fyi: d.fyi.flatMap((g) => g.items.map((a) => a.id)) };
  const n = p.s.notify;
  // Three clear states: ✓ on (green) · ◐ some (amber) · off (dark). The level's own colour is in its heading.
  const LOOK = { on: ["✓", "", "#22e07a", "rgba(34,224,122,.12)", "#fff"], some: ["◐", ": some", "#f59e0b", "rgba(245,158,11,.12)", "#fff"], off: ["", ": off", "rgba(255,255,255,.2)", "#080d12", "#aebdcc"] } as const;
  const chip = (label: string, state: "on" | "some" | "off", onClick?: () => void, hint?: string) => { const [ic, after, line, bg, ink] = LOOK[state]; return <button key={label} type="button" disabled={!onClick} aria-pressed={state === "on" ? true : state === "some" ? "mixed" : false} title={hint} onClick={onClick}
    className="min-h-[42px] border px-3 py-1.5 text-[13.5px] disabled:cursor-default" style={{ borderColor: line, color: ink, background: bg }}>{ic && <span aria-hidden="true" style={{ color: line }}>{ic} </span>}{label}{after}</button>; };
  const stateOf = (v: boolean[]) => (v.every(Boolean) ? "on" : v.some(Boolean) ? "some" : "off");
  const setHub = (kinds: NotifyEvent[], f: "popup" | "flash", on: boolean) => p.onChange({ ...p.s, notify: { ...n, ev: { ...n.ev, ...Object.fromEntries(kinds.map((k) => [k, { ...n.ev[k], [f]: on }])) } as AppSettings["notify"]["ev"] } });

  return (
    <main ref={main} className="min-w-0 flex-1 overflow-auto px-6 py-5" aria-label="Alert Centre">
      <div className="flex flex-wrap items-center gap-2.5"><h1 className="m-0 font-head text-[24px] font-bold tracking-[4px] text-cyan">ALERT CENTRE</h1><span className="flex-1" />
        {([["all", "All"], ...LEVELS.map((l) => [l.id, l.name])] as [typeof tab, string][]).map(([k, l]) => <button key={k} type="button" aria-pressed={tab === k} onClick={() => setTab(k)} className={`${btn} ${tab === k ? "border-cyan bg-cyan/10 text-white" : "border-white/20 text-dim"}`}>{l}</button>)}</div>
      {err && <p role="alert" className="mb-0 mt-3 border-l-[3px] border-bad bg-bad/10 px-3 py-2 text-[13px] text-white">⚠ {err}</p>}
      <div className="mt-4 flex flex-wrap items-start gap-5">
        <div className="flex min-w-0 flex-[3_1_480px] flex-col gap-4">
          {LEVELS.filter((l) => tab === "all" || tab === l.id).map((l) => <section key={l.id} aria-label={l.name} className="border bg-panel" style={{ borderColor: l.id === "ask" && count.ask ? "#f59e0b99" : "rgba(0,217,255,.2)" }}>
            <div className="flex flex-wrap items-baseline gap-x-3.5 gap-y-1 px-4 py-3"><h2 className="m-0 font-head text-[18px] font-bold" style={{ color: l.color }}>{l.name} · {count[l.id]}</h2><span className="text-[13px] text-[#aebdcc]">{l.info}</span>
              {ids[l.id].length > 1 && <button type="button" disabled={busy} onClick={() => void markRead(ids[l.id])} className="ml-auto text-[12.5px] text-cyan hover:underline disabled:opacity-45">Mark all as read</button>}</div>
            {l.id === "ask" && d.ask.map((a) => <div key={a.key} className="flex flex-wrap items-center gap-3 border-t border-white/[.07] px-4 py-3"><div className="min-w-0 flex-[1_1_260px]"><b className="block break-words text-[15px] font-normal text-white">{a.title}</b><small className="block break-words text-[13px] text-[#aebdcc]">{sub(a.body, ago(a.at))}</small></div>
              <button type="button" onClick={() => (a.kind === "invite" ? openProject(a.projectId, p.onPage) : p.onPage(a.kind === "ticket" ? "panel-tickets" : "panel-register"))} className={btn} style={{ borderColor: l.color, color: l.color }}>{a.kind === "invite" ? "Answer" : a.kind === "ticket" ? "Open tickets" : "Review"}</button></div>)}
            {l.id === "you" && d.you.map((a) => row(a, l.color))}
            {l.id === "fyi" && d.fyi.map((g) => (g.items.length === 1 ? row(g.items[0]!, l.color) : <div key={g.key}>
              <div className="flex flex-wrap items-center gap-3 border-t border-white/[.07] px-4 py-3"><div className="min-w-0 flex-[1_1_260px]"><b className="block text-[15px] font-normal text-white">{g.title}</b><small className="text-[13px] text-[#aebdcc]">{sub("Last one " + ago(g.at))}</small></div>
                <button type="button" aria-expanded={open === g.key} onClick={() => setOpen(open === g.key ? null : g.key)} className={btn} style={{ borderColor: l.color, color: l.color }}>{open === g.key ? "Hide" : "See them"}</button></div>
              {open === g.key && g.items.map((a) => row(a, l.color, true))}</div>))}
            {!count[l.id] && <p className="m-0 border-t border-white/[.07] px-4 py-4 text-[14px] text-dim">✓ All clear</p>}
          </section>)}
          {d.more > 0 && <p className="m-0 text-[13px] text-dim">+ {d.more} older unread alerts. They show here when you clear some of these.</p>}
          {tab === "all" && <section aria-label="Earlier alerts" className="border border-white/10 bg-panel">
            <div className="flex items-center gap-3 px-4 py-3"><h2 className="m-0 font-head text-[16px] font-bold text-[#aeb9c4]">Earlier</h2><span className="text-[13px] text-[#aebdcc]">Alerts you already read</span></div>
            {old?.items.map((a) => row(a, "#9fb0c0"))}
            {old && !old.items.length && <p className="m-0 border-t border-white/[.07] px-4 py-4 text-[14px] text-dim">Nothing here yet</p>}
            {(!old || old.next) && <div className="border-t border-white/[.07] px-4 py-3"><button type="button" disabled={busy} onClick={() => void earlier()} className={`${btn} border-white/25 text-white`}>{busy ? "Loading…" : old ? "Show more" : "Show earlier alerts"}</button></div>}
          </section>}
        </div>
        <aside aria-label="Where alerts reach me" className="flex min-w-0 flex-[2_1_360px] flex-col gap-4 border border-cyan/20 bg-panel px-5 py-4">
          <h2 className="m-0 font-head text-[19px] font-bold text-white">Where alerts reach me</h2>
          {LEVELS.map((l) => { const pop = stateOf(l.hub.map((k) => n.ev[k].popup)), fl = stateOf(l.hub.map((k) => n.ev[k].flash)), ph = stateOf(l.phone.map((k) => d.phone.ev[k] !== false));
            return <div key={l.id} role="group" aria-label={l.name}><b className="mb-2 block text-[15px] font-normal" style={{ color: l.color }}>{l.name}</b><div className="flex flex-wrap gap-2">
              {chip("Alerts list", "on", undefined, "Always on")}
              {chip("Pop-up", pop, p.ready ? () => setHub(l.hub, "popup", pop !== "on") : undefined, p.ready ? undefined : "Your settings are still loading")}
              {chip("Flash", fl, p.ready ? () => setHub(l.hub, "flash", fl !== "on") : undefined, "Taskbar button, and the screen edge for important alerts")}
              {d.phone.count ? chip("Phone", ph, () => void setPhone(l.phone, ph !== "on")) : chip("Phone (not set up)", "off")}</div></div>; })}
          <p className="m-0 text-[13px] leading-relaxed text-[#aebdcc]">“Some” means only some alerts of that level. When someone shares a note with you, it uses the “Needs an answer” switches. Your own note reminders use “For you”. {!d.phone.count && "Phone: open the 505th website on your phone, then Profile → Phone & Sounds. "}<button type="button" onClick={() => p.onPage("my-notifications")} className="text-cyan hover:underline">Set each alert one by one</button></p>
          <div className="flex flex-col gap-2.5 border-t border-white/10 pt-4"><label htmlFor="al-dnd" className="text-[14px] text-[#c6d0da]">Do not disturb on this app, in your own time zone</label>
            <select id="al-dnd" disabled={!p.ready} value={n.dnd} onChange={(e) => p.onChange({ ...p.s, notify: { ...n, dnd: e.target.value as AppSettings["notify"]["dnd"] } })} className="min-h-[42px] border border-cyan/30 bg-[#070a0f] px-3 text-[14px] text-white">
              <option value="off">Off</option><option value="night">Night, 23:00 to 08:00</option><option value="custom">My own times, {n.dndFrom} to {n.dndTo}</option><option value="on">Always on</option></select>
            <p className="m-0 text-[13px] leading-relaxed text-[#aebdcc]">Alerts wait, and you get one summary when it ends. Events you signed up for {n.letOps ? "still come through" : "wait too"}.</p>
            <button type="button" onClick={() => fire("test", { id: "test", title: "Test", body: "This is the screen flash.", urgent: true }, { popup: false, taskbar: false, edge: true, sound: false })} className="min-h-[44px] border border-amber text-[14px] text-amber hover:bg-amber/10">Test the screen flash</button></div>
        </aside>
      </div>
    </main>
  );
}
