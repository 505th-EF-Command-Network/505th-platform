import { openAlert } from "../openItem";
import { useEffect, useState } from "react";
import { myTz } from "../settings";
import type { NetState, Overview, Summary } from "../../../preload/api";
import { STATE, countdown, pageName, tzAbbr, ukTime } from "../ui";
import { Rsvp } from "./Rsvp";
import { Guard } from "./Guard";
import { NotesWidget } from "../pages/Notes";
const Body = ({ f, p }: { f: (p: P) => React.ReactNode; p: P }) => <>{f(p)}</>;

/**
 * App Dashboard (approved mock 2026-11-11 — app only, better than the website):
 * widget grid you can customise (drag to move · S/M/L/XL/FULL · ✕ remove · ＋ add · reset), saved to your account.
 * Widgets: Manpower snapshot · Next event · My service · Attendance trend · Alerts · Staff on duty · This week · Recruitment
 * · BCT queue · System status · Live activity · Quick actions. Each opens its page inside the app.
 */
export type Dash = [string, number][];
export const DEFAULT_DASH: Dash = [["kpi", 5], ["next", 3], ["me", 2], ["alerts", 2], ["att", 3], ["staff", 3], ["events", 4], ["recruit", 2], ["system", 3], ["activity", 3], ["bct", 2]];
const SIZE: Record<number, string> = { 1: "col-span-3 row-span-2", 2: "col-span-4 row-span-3", 3: "col-span-6 row-span-3", 4: "col-span-8 row-span-3", 5: "col-span-12 row-span-2" };
const OPC: Record<string, string> = { main_op: "#ff4d4d", patrol: "#a78bfa", training: "#00d9ff", fun_op: "#f59e0b" };
type P = { sum: Summary; ov: Overview | null; net: NetState; onPage: (id: string) => void; onRefresh: () => void; now: number };

const Row = (p: { children: React.ReactNode; onClick?: () => void }) => (
  <button type="button" onClick={p.onClick} className="flex w-full items-center gap-2 border-b border-cyan/[.07] py-1.5 text-left text-[12px] last:border-0 hover:bg-cyan/[.04]">{p.children}</button>);
const Bar = ({ pct, c }: { pct: number; c: string }) => <i className="block h-[5px] bg-[#13283a]"><i className="grow-x block h-full" style={{ width: `${Math.max(0, Math.min(100, pct))}%`, background: c }} /></i>;
const rc = (p: number | null) => (p == null ? "#4b5765" : p >= 75 ? "#22e07a" : p >= 50 ? "#f59e0b" : "#ff4d4d");
const Empty = ({ t }: { t: string }) => <p className="py-6 text-center text-[11px] tracking-[2px] text-dimmer">{t}</p>;

const W: Record<string, { title: string; desc: string; size: number; page?: string; live?: boolean; body: (p: P) => React.ReactNode }> = {
  kpi: { title: "MANPOWER SNAPSHOT", desc: "Active, attendance, BCT queue, tickets", size: 5, page: "panel-roster", body: ({ ov, onPage }) => {
    const m = ov?.manpower;
    return <div className="grid h-full grid-cols-4 gap-2.5">{([[m?.active ?? "—", "ACTIVE", "#22e07a", "panel-roster"], [m ? `${m.rate}%` : "—", "ATTENDANCE (UNIT)", rc(m?.rate ?? null), "panel-attendance"],
      [m?.bct ?? "—", "WAITING BCT", m?.bct ? "#f59e0b" : "#fff", "panel-register"], [m?.tickets ?? "—", "TICKETS WAITING", m?.tickets ? "#ff4d4d" : "#fff", "panel-tickets"]] as [string | number, string, string, string][]).map(([v, l, c, pg]) => (
      <button key={l} type="button" onClick={() => onPage(pg)} className="flex flex-col justify-between border border-cyan/10 p-2.5 text-left hover:border-cyan/40"><span className="text-[10px] tracking-[2px] text-dim">{l}</span>
        <b className="font-head text-[34px] leading-none" style={{ color: c }}>{v}</b>{l === "ACTIVE" && m ? <small className="text-[10.5px] text-dim">{m.reserves} reserves · {m.at3} at 3/3</small> : <small /> }</button>))}</div>; } },
  next: { title: "NEXT EVENT", desc: "Live countdown + change your sign-up (updates Discord)", size: 3, page: "panel-events", live: true, body: ({ sum, now, onRefresh }) => {
    const op = sum.ops[0];
    if (!op) return <Empty t="NO EVENTS SCHEDULED" />;
    const ms = Date.parse(op.startAtISO) - now;
    return <>
      <div className="text-[10px] tracking-[2px] text-dim">{op.title.toUpperCase()} · {ukTime(op.startAtISO, { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }).toUpperCase()} {tzAbbr(op.startAtISO)}</div>
      <div className="my-2 font-head text-[38px] font-bold tracking-[2px] text-white">{ms <= 0 ? <span className="text-ok">● LIVE NOW</span> : countdown(ms)}</div>
      <Bar pct={op.signedUp * 4} c="#22e07a" />
      <div className="mb-2 mt-2 text-[12px]"><span className="text-ok">{op.signedUp} signed up</span> · <span className="text-dim">You: </span>{op.mine ? <span className="text-ok">{op.mine}</span> : <span className="text-amber">not signed up</span>}</div>
      <Rsvp eventId={op.id} buttons={op.buttons ?? []} myChoice={op.myChoice ?? null} myWaiting={!!op.myWaiting} open={op.open ?? false} linked={op.linked ?? false} onDone={onRefresh} />
      {sum.ops.slice(1).map((o) => <div key={o.id} className="mt-1.5 flex text-[11.5px] text-dim"><span className="text-[#c6d0da]">{o.title}</span><span className="ml-auto">{ukTime(o.startAtISO, { weekday: "short", hour: "2-digit", minute: "2-digit" })}</span></div>)}
      </>; } },
  me: { title: "MY SERVICE", desc: "Your attendance ring, this month, PT, awards", size: 2, body: ({ sum, ov }) => {
    const me = sum.me, pct = me.opsEligible ? Math.round((me.opsAttended / me.opsEligible) * 100) : null;
    return <>
      <div className="flex items-center gap-3.5">
        <div className="relative h-[104px] w-[104px] shrink-0"><svg viewBox="0 0 110 110" className="h-full w-full -rotate-90"><circle cx="55" cy="55" r="48" fill="none" stroke="#13283a" strokeWidth="9" />
          <circle cx="55" cy="55" r="48" fill="none" stroke={rc(pct)} strokeWidth="9" strokeLinecap="round" strokeDasharray="302" className="ring" style={{ ["--o" as string]: 302 - (302 * (pct ?? 0)) / 100, strokeDashoffset: 302 }} /></svg>
          <b className="absolute inset-0 grid place-items-center font-head text-[22px] text-white">{pct == null ? "—" : `${pct}%`}</b></div>
        <div><div className="text-[10px] tracking-[2px] text-dim">THIS MONTH</div><div className="text-[20px] text-white">{me.attendance} / 3 <small className="text-[11px] text-dim">ATT</small></div>
          <div className="mt-1.5 text-[10px] tracking-[2px] text-dim">PT</div><div className="text-[20px] text-cyan">{me.pt}</div></div>
      </div>
      <div className="mt-3 text-[11px] text-dim">{me.attendance >= 3 ? "+1 PT at the monthly reset" : `${3 - me.attendance} more op${3 - me.attendance === 1 ? "" : "s"} = +1 PT`} · ops {me.opsAttended}/{me.opsEligible}</div>
      <div className="mt-1 text-[11px] text-dim">▬ {ov?.me.ribbons ?? 0} ribbons · ★ {ov?.me.medals ?? 0} medals · ⚠ {ov?.me.warnings ?? 0} warnings</div></>; } },
  att: { title: "ATTENDANCE TREND", desc: "Turnout % for the last 8 locked ops", size: 3, page: "panel-attendance", body: ({ ov }) => {
    const t = ov?.trend ?? [];
    if (!t.length) return <Empty t="NO LOCKED OPS YET" />;
    return <div className="flex h-[calc(100%-18px)] items-end gap-1.5 pt-2">{t.map((x, i) => (
      <div key={i} title={`${x.title} · ${x.pct}%`} className="relative flex h-full flex-1 flex-col justify-end">
        <span className="mb-1 text-center text-[10px] text-[#c6d0da]">{x.pct}%</span>
        <i className="grow-y block bg-gradient-to-t from-cyan/20 to-cyan" style={{ height: `${Math.max(3, x.pct)}%`, animationDelay: `${i * 70}ms` }} />
        <span className="absolute -bottom-[16px] left-1/2 -translate-x-1/2 whitespace-nowrap text-[9px] text-dim">{x.label}</span></div>))}</div>; } },
  alerts: { title: "ALERTS", desc: "Promotions, warnings, mentions", size: 2, body: ({ sum, onRefresh, onPage }) => {
    // Same title in a row (e.g. "Cortana back online" ×3) → one line with a count.
    const list: { a: Summary["alerts"][number]; n: number; ids: string[] }[] = [];
    for (const a of sum.alerts.slice(0, 40)) { const l = list[list.length - 1]; if (l && l.a.title === a.title) { l.n++; l.ids.push(a.id); } else list.push({ a, n: 1, ids: [a.id] }); }
    const icon = (t: string) => /online|back/i.test(t) ? "✅" : /updat|restart/i.test(t) ? "⟳" : /shut|offline|down/i.test(t) ? "⛔" : /remind|note/i.test(t) ? "⏰" : /message|dm/i.test(t) ? "💬" : /ticket/i.test(t) ? "🎫" : /promot|rank|medal|ribbon/i.test(t) ? "★" : /warn/i.test(t) ? "⚠" : "🔔";
    return list.length ? <>{list.map(({ a, n, ids }) => (
    <Row key={a.id} onClick={() => { if (!a.read) void window.cn.hub.readAlerts({ ids }).then(onRefresh); openAlert(a, onPage); }}>
      {!a.read ? <i className="h-2 w-2 shrink-0 rounded-full bg-cyan" /> : <i className="h-2 w-2 shrink-0" />}<span className="w-4 shrink-0 text-center text-[12px]">{icon(a.title)}</span>
      <span className={`min-w-0 flex-1 truncate ${a.read ? "text-[#9fb3c4]" : "text-white"}`}>{a.title.replace(/^⏰\s*/, "")}</span>
      {n > 1 && <span className="shrink-0 border border-cyan/25 px-1 text-[10px] text-dim">×{n}</span>}
      </Row>))}</> : <Empty t="ALL CLEAR" />; } },
  staff: { title: "STAFF ONLINE", desc: "Who's on the Hub or the Terminal now, and how much they use it this week", size: 3, body: ({ sum, onPage }) => <StaffV2 staff={sum.staff} me={sum.me.uid} onPage={onPage} /> },
  clocks: { title: "DIGITAL CLOCKS", desc: "Unit time zones (★ PST first) + each staff member's own local time", size: 3, live: true, body: ({ sum, now }) => <Clocks staff={sum.staff} me={sum.me.uid} now={now} /> },
  events: { title: "THIS WEEK", desc: "7-day mini calendar of ops", size: 4, page: "panel-events", body: ({ ov, onPage }) => {
    const days = Array.from({ length: 7 }, (_, i) => new Date(Date.now() + i * 864e5).toLocaleDateString("en-CA", { timeZone: myTz() }));
    return <div className="grid h-full grid-cols-7 gap-1.5">{days.map((d, i) => {
      const evs = (ov?.week ?? []).filter((e) => new Date(e.startAtISO).toLocaleDateString("en-CA", { timeZone: myTz() }) === d);
      return <button key={d} type="button" onClick={() => onPage("panel-events")} className={`border p-1.5 text-left text-[10px] hover:border-cyan/50 ${i === 0 ? "border-cyan" : "border-cyan/10"}`}>
        <span className={i === 0 ? "text-cyan" : "text-dim"}>{new Date(`${d}T12:00:00`).toLocaleDateString("en-GB", { weekday: "short", day: "numeric" }).toUpperCase()}</span>
        {evs.map((e) => <div key={e.id} className="mt-1.5 truncate border-l-[3px] bg-[#0d1a27] px-1 py-0.5 text-white" style={{ borderColor: OPC[e.opType] ?? "#00d9ff" }}>{ukTime(e.startAtISO)} {e.title}</div>)}</button>; })}</div>; } },
  recruit: { title: "RECRUITMENT", desc: "Where recruits came from this month", size: 2, page: "panel-recruit-source", body: ({ ov }) => {
    const r = ov?.recruitment;
    if (!r) return <Empty t="NO ACCESS" />;
    const max = Math.max(1, ...r.sources.map((s) => s[1]));
    return <><div className="text-[10px] tracking-[2px] text-dim">{r.count} RECRUIT{r.count === 1 ? "" : "S"} · {r.avg} AVG DAYS TO APPROVE</div>
      {r.sources.length ? r.sources.slice(0, 5).map(([s, n], i) => <div key={s} className="mt-2 text-[12px]">{s}<span className="float-right text-white">{n}</span><Bar pct={(n / max) * 100} c={["#ff4d4d", "#a78bfa", "#22e07a", "#00d9ff", "#f59e0b"][i]!} /></div>) : <Empty t="NONE THIS MONTH YET" />}</>; } },
  notes: { title: "NOTES", desc: "📌 Pinned notes + ⏰ your next reminders", size: 2, page: "panel-notes", body: ({ onPage }) => <NotesWidget onPage={onPage} /> },
  bct: { title: "BCT QUEUE", desc: "Recruits waiting for approval", size: 2, page: "panel-register", body: ({ ov, onPage }) => {
    const q = ov?.bctQueue;
    if (!q) return <Empty t="NO ACCESS" />;
    return <>{q.length ? q.map((u) => { const c = u.days > 14 ? "#ff4d4d" : u.days > 7 ? "#f59e0b" : "#22e07a"; return <Row key={u.id} onClick={() => onPage("panel-register")}><span className="min-w-0 flex-1 truncate text-white">{u.name}</span>
      <span className="border px-1 text-[9.5px] tracking-[1px]" style={{ color: c, borderColor: c }}>{u.days}D WAITING</span></Row>; }) : <Empty t="NOBODY WAITING" />}
      <button type="button" onClick={() => onPage("panel-register")} className="mt-2 w-full border border-amber bg-amber py-1.5 text-[10.5px] font-bold tracking-[1.5px] text-black">OPEN BCT APPROVALS →</button></>; } },
  system: { title: "SYSTEM STATUS", desc: "Cortana, Discord, database, website, media, live net + ping", size: 3, body: ({ ov, sum, net, onRefresh }) => {
    const s = ov?.system, cor = s?.cortana ?? { online: sum.system.cortana.online, pingMs: sum.system.cortana.pingMs, cpu: null, startedAtISO: null, missingPerms: 0, errors24h: 0, jobsQueued: 0 };
    const rows: [string, string, string, boolean][] = [
      ["🤖", "Cortana", cor.online ? "Online" : "Offline", cor.online], ["💬", "Discord API", cor.online ? (cor.missingPerms ? `${cor.missingPerms} perms missing` : "Operational") : "Unknown", cor.online && !cor.missingPerms],
      ["🗄", "Database", s ? "Connected" : "…", !!s], ["🌐", "Website", s?.website ? "Operational" : "…", !!s?.website],
      ["🖥", "Bot server", cor.online ? `Online${cor.cpu != null ? ` · CPU ${cor.cpu}%` : ""}` : "Offline", cor.online], ["🖼", "Media storage", s?.media ? "Operational" : "Not set up", !!s?.media],
      ["⚡", "505th Net (live)", net.state === "live" ? "Operational" : net.state === "connecting" ? "Connecting" : "Off", net.state === "live"], ["⚙", "Cortana jobs", cor.jobsQueued ? `${cor.jobsQueued} queued` : "Clear", !cor.jobsQueued],
    ];
    const bad = rows.filter((r) => !r[3]).length;
    const up = cor.startedAtISO ? Math.max(0, Date.now() - Date.parse(cor.startedAtISO)) : 0;
    return <>
      <div className="-mt-0.5 mb-2 flex items-center gap-2"><i className={`h-[9px] w-[9px] rounded-full ${bad ? "bg-amber" : "animate-pulse bg-ok"}`} /><b className="text-[14px] text-white">{bad ? `${bad} issue${bad === 1 ? "" : "s"}` : "All systems operational"}</b>
        <span className="text-[11px] text-dim">· checked {ov ? ukTime(ov.at) : "…"}</span><div className="flex-1" />
        <button type="button" aria-label="Check again" onClick={onRefresh} className="border border-cyan/20 px-2 py-0.5 text-cyan hover:border-cyan">↻</button></div>
      <div className="grid grid-cols-2 gap-x-5">{rows.map(([i, k, v, ok]) => <div key={k} className="flex items-center gap-2 border-b border-cyan/[.06] py-[5px] text-[12px]"><span className="w-[18px] text-center opacity-85">{i}</span><span className="flex-1 text-[#d6dde6]">{k}</span><b className="font-normal" style={{ color: ok ? "#22e07a" : "#f59e0b" }}>{v}</b></div>)}</div>
      <div className="mt-2 flex gap-5 border-t border-cyan/15 pt-2 text-[12px]"><span>Bot ping <span className="text-amber">⚡</span> <b className="text-ok">{cor.pingMs != null ? `${cor.pingMs} ms` : "—"}</b></span><span>Database <span className="text-amber">⚡</span> <b className="text-ok">{s ? `${s.dbMs} ms` : "—"}</b></span>
        {up > 0 && <span className="ml-auto text-dim">Uptime {Math.floor(up / 864e5)}d {Math.floor((up % 864e5) / 36e5)}h</span>}</div></>; } },
  activity: { title: "LIVE ACTIVITY", desc: "What staff just did (Audit Log)", size: 3, live: true, body: ({ ov }) => {
    const a = ov?.activity;
    if (!a) return <Empty t="NEEDS AUDIT LOG ACCESS" />;
    return a.length ? <>{a.map((x, i) => <div key={i} className="flex gap-2 border-b border-cyan/[.07] py-1.5 text-[11.5px] last:border-0"><span className="w-[38px] shrink-0 text-[10.5px] text-dim">{x.at ? ukTime(x.at) : ""}</span>
      {(() => { const nick = x.by.match(/[“"](.+?)[”"]/)?.[1]; const dup = !!nick && x.details.includes(nick);
        return <span className="min-w-0 truncate"><span className="mr-1.5 border border-cyan/25 px-1 text-[9.5px] uppercase tracking-[1px] text-dim">{x.action.replace(/^cortana\s+/i, "")}</span>
          {!dup && <b className="mr-1 font-normal text-cyan">{x.by}</b>}<span className="text-[#c6d0da]">{x.details || x.action}</span></span>; })()}</div>)}</> : <Empty t="NOTHING YET" />; } },
  quick: { title: "QUICK ACTIONS", desc: "One-click shortcuts", size: 1, body: ({ onPage }) => <div className="grid grid-cols-2 gap-1.5">{([["📅 New event", "panel-events"], ["▣ Take roll", "panel-attendance"], ["✦ Write AAR", "panel-aar"], ["☰ Roster", "panel-roster"]] as [string, string][]).map(([l, pg]) =>
    <button key={l} type="button" onClick={() => onPage(pg)} className="border border-cyan/25 py-1.5 text-[11px] text-cyan hover:bg-cyan/10">{l}</button>)}</div> },
};

export function Dashboard(p: { sum: Summary; ov: Overview | null; net: NetState; dash: Dash; onDash: (d: Dash) => void; onPage: (id: string) => void; onRefresh: () => void }) {
  const [now, setNow] = useState(Date.now());
  const [edit, setEdit] = useState(false);
  const [gal, setGal] = useState(false);
  const [drag, setDrag] = useState<number | null>(null);
  const [over, setOver] = useState<number | null>(null);
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, []);
  const me = p.sum.me;
  // Greeting follows MY time zone (Settings → Time & Region), not UK time — 9 pm in the US is "evening".
  const hour = Number(new Date(now).toLocaleString("en-GB", { timeZone: myTz(), hour: "2-digit", hourCycle: "h23" }));
  const greet = hour >= 5 && hour < 12 ? "GOOD MORNING" : hour >= 12 && hour < 18 ? "GOOD AFTERNOON" : "GOOD EVENING";
  const first = (/"([^"]+)"/.exec(me.name)?.[1] ?? me.name.trim().split(/\s+/).pop() ?? "").toUpperCase();
  const dash = p.dash.filter(([k]) => W[k]);
  const props: P = { sum: p.sum, ov: p.ov, net: p.net, onPage: p.onPage, onRefresh: p.onRefresh, now };
  return (
    <main className="min-w-0 flex-1 overflow-auto px-6 py-5" aria-label="Dashboard">
      <div className="rise mb-4 flex items-end gap-4">
        <div><h1 className="m-0 font-head text-[26px] font-bold tracking-[4px] text-white">{greet}, <span className="text-cyan">{first}</span></h1>
          <small className="mt-1 block text-[11px] tracking-[2px] text-dim">{ukTime(now, { weekday: "long", day: "numeric", month: "long", year: "numeric" }).toUpperCase()} · {(me.platoon || "—").toUpperCase()} · {(me.rank.split("/").pop() || "").trim().toUpperCase()}</small></div>
        <div className="flex-1" />
        <button type="button" aria-pressed={edit} onClick={() => { setEdit(!edit); setGal(false); }} className={`border px-3.5 py-2 text-[11px] tracking-[1.5px] ${edit ? "border-amber bg-amber font-bold text-black" : "border-cyan text-cyan hover:bg-cyan/10"}`}>{edit ? "✓ DONE" : "✎ CUSTOMISE DASHBOARD"}</button>
      </div>
      {edit && <div className="rise mb-3.5 flex items-center gap-2.5 border border-amber bg-amber/5 px-3 py-2 text-[12px] text-amber">✎ CUSTOMISE MODE — drag cards to move · S / M / L / XL / FULL to resize · ✕ to remove · saved to your account<div className="flex-1" />
        <button type="button" onClick={() => setGal(true)} className="border border-amber px-2.5 py-1 text-[11px] tracking-[1.5px]">＋ ADD WIDGET</button>
        <button type="button" onClick={() => p.onDash(DEFAULT_DASH)} className="border border-amber px-2.5 py-1 text-[11px] tracking-[1.5px]">↺ RESET</button></div>}
      <div className="grid grid-flow-dense grid-cols-12 gap-3" style={{ gridAutoRows: 86 }}>
        {dash.map(([k, s], i) => { const w = W[k]!; return (
          <section key={k} aria-label={w.title} draggable={edit} onDragStart={() => setDrag(i)} onDragOver={(e) => { e.preventDefault(); setOver(i); }} onDragEnd={() => { setDrag(null); setOver(null); }}
            onDrop={(e) => { e.preventDefault(); if (drag != null && drag !== i) { const d = [...dash]; const [m] = d.splice(drag, 1); d.splice(i, 0, m!); p.onDash(d); } setDrag(null); setOver(null); }}
            className={`widget rise relative flex flex-col overflow-hidden border bg-gradient-to-br from-[#0e151c] to-[#0b1016] ${SIZE[s] ?? SIZE[2]} ${edit ? "wob cursor-grab border-dashed border-amber/60" : "border-cyan/15 hover:border-cyan/40 hover:shadow-[0_8px_28px_-10px_rgba(0,217,255,.35)]"} ${drag === i ? "opacity-30" : ""} ${over === i && drag != null ? "outline outline-2 outline-amber" : ""}`}
            style={{ animationDelay: `${i * 0.05}s` }}>
            {edit && <div className="absolute right-1.5 top-1.5 z-10 flex gap-1">{([["S", 1], ["M", 2], ["L", 3], ["XL", 4], ["FULL", 5]] as [string, number][]).map(([l, z]) =>
              <button key={l} type="button" onClick={() => p.onDash(dash.map((x, j) => (j === i ? [x[0], z] : x)))} className={`border border-amber px-1.5 text-[10px] ${s === z ? "bg-amber text-black" : "bg-black/80 text-amber"}`}>{l}</button>)}
              <button type="button" aria-label={`Remove ${w.title}`} onClick={() => p.onDash(dash.filter((_, j) => j !== i))} className="border border-amber bg-black/80 px-1.5 text-[10px] text-amber">✕</button></div>}
            <h3 className="m-0 flex items-center gap-2 border-b border-cyan/[.12] px-3 py-2.5 text-[11px] font-normal tracking-[3px] text-cyan">{w.title}
              {!edit && (w.live ? <em className="ml-auto animate-pulse text-[10px] not-italic text-ok">● LIVE</em> : w.page ? <button type="button" onClick={() => p.onPage(w.page!)} className="ml-auto text-[11px] text-dim hover:text-cyan" aria-label={`Open ${w.title}`}>↗</button> : null)}</h3>
            <div className="wscroll min-h-0 flex-1 overflow-y-auto overflow-x-hidden p-3"><Guard small label={w.title}><Body f={w.body} p={props} /></Guard></div>
          </section>); })}
        {!dash.length && <div className="col-span-12 row-span-2 grid place-items-center border border-dashed border-cyan/20 text-[12px] tracking-[2px] text-dim">NO WIDGETS — ✎ CUSTOMISE → ＋ ADD WIDGET</div>}
      </div>
      {gal && (
        <aside className="rise fixed bottom-0 right-0 top-[58px] z-40 w-[340px] overflow-auto border-l border-amber bg-[#0a0f15] p-3.5 shadow-[-20px_0_40px_rgba(0,0,0,.6)]" aria-label="Add widget">
          <div className="flex"><h4 className="m-0 tracking-[3px] text-amber">＋ ADD WIDGET</h4><button type="button" onClick={() => setGal(false)} aria-label="Close" className="ml-auto text-dim">✕</button></div>
          <small className="text-dim">Click to add. Greyed = already on your dashboard.</small>
          {Object.entries(W).map(([k, w]) => { const on = dash.some((d) => d[0] === k); return (
            <button key={k} type="button" disabled={on} onClick={() => p.onDash([[k, w.size], ...dash])} className="mt-2 block w-full border border-cyan/15 p-2.5 text-left hover:border-cyan disabled:opacity-35">
              <b className="block text-white">{w.title}</b><small className="text-dim">{w.desc}</small></button>); })}
        </aside>)}
    </main>
  );
}

/** Staff Online v2 (approved mock 2026-11-13): Hub + Terminal only — no Discord / voice. Usage from Cortana's staff_usage log. */
function StaffV2({ staff, me, onPage }: { staff: Summary["staff"]; me: string; onPage: (p: string) => void }) {
  const [f, setF] = useState<"all" | "on" | "hub" | "web" | "off">("all");
  const [q, setQ] = useState("");
  const hm = (m: number) => (m ? (m >= 60 ? `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, "0")}m` : `${m}m`) : "—");
  const ago = (iso: string) => { const m = Math.round((Date.now() - Date.parse(iso)) / 60000); return m < 60 ? `${m} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} days ago`; };
  const rows = staff.map((s) => ({ s, hub: s.where === "hub" || s.where === "both", web: s.where === "terminal" || s.where === "both", u: s.usage ?? { weekMins: 0, days: 0, bars: [0, 0, 0, 0, 0, 0, 0], lastISO: "" } }))
    .map((r) => ({ ...r, on: r.hub || r.web }));
  const shown = rows.filter((r) => (f === "all" || (f === "on" && r.on) || (f === "hub" && r.hub) || (f === "web" && r.web) || (f === "off" && !r.on)) && r.s.name.toLowerCase().includes(q.toLowerCase()))
    .sort((a, b) => Number(b.on) - Number(a.on) || b.u.weekMins - a.u.weekMins || a.s.name.localeCompare(b.s.name));
  const total = rows.reduce((t, r) => t + r.u.weekMins, 0), top = [...rows].sort((a, b) => b.u.weekMins - a.u.weekMins)[0];
  const stale = rows.filter((r) => !r.on && (!r.u.lastISO || Date.now() - Date.parse(r.u.lastISO) > 7 * 864e5)).length;
  const max = Math.max(60, ...rows.flatMap((r) => r.u.bars));
  const K = ({ l, n, c, d }: { l: string; n: number; c: string; d: string }) => <div className="border border-cyan/15 bg-black/25 px-2.5 py-1.5"><small className="block text-[9px] tracking-[2px] text-dim">{l}</small><b className="block font-head text-[22px]" style={{ color: c }}>{n}</b><span className="text-[10px] text-dim">{d}</span></div>;
  return <div>
    <div className="mb-2.5 grid grid-cols-4 gap-2"><K l="ON NOW" n={rows.filter((r) => r.on).length} c="#22e07a" d={`of ${rows.length} staff`} /><K l="ON THE HUB" n={rows.filter((r) => r.hub).length} c="var(--color-cyan)" d="app open" />
      <K l="ON TERMINAL" n={rows.filter((r) => r.web).length} c="#f59e0b" d="website" /><K l="NOT SEEN 7+ DAYS" n={stale} c="#f59e0b" d="Hub or Terminal" /></div>
    <div className="mb-2 flex flex-wrap gap-1.5">{([["all", "ALL"], ["on", "ON NOW"], ["hub", "HUB"], ["web", "TERMINAL"], ["off", "OFFLINE"]] as const).map(([k, l]) =>
      <button key={k} type="button" onClick={() => setF(k)} className={`border px-2 py-0.5 text-[10px] tracking-[1.5px] ${f === k ? "border-cyan bg-cyan/10 text-cyan" : "border-cyan/20 text-dim hover:text-white"}`}>{l}</button>)}
      <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="⌕ Find staff…" aria-label="Find staff" className="ml-auto w-[140px] border border-cyan/20 bg-[#070a0f] px-2 py-0.5 text-[11px] text-white" /></div>
    <table className="w-full border-collapse text-[12px]"><thead><tr className="text-[9px] tracking-[2px] text-dim"><th className="py-1 text-left font-normal">STAFF</th><th className="text-left font-normal">WHERE NOW</th><th className="text-left font-normal">DOING</th><th className="text-left font-normal">THIS WEEK</th><th className="text-right font-normal">LAST 7 DAYS</th></tr></thead>
      <tbody>{shown.map(({ s, hub, web, on, u }) => <tr key={s.uid} className={`border-t border-white/5 ${on ? "" : "opacity-50"}`}>
        <td className="py-1.5"><div className="flex items-center gap-2"><span className="relative">{s.photo ? <img src={s.photo} alt="" className="h-7 w-7 rounded-full object-cover" /> : <span className="grid h-7 w-7 place-items-center rounded-full bg-cyan/20 text-[10px] text-cyan">{s.name.slice(0, 1)}</span>}
          {on && <i className="absolute -bottom-px -right-px h-2.5 w-2.5 rounded-full border-2 border-[#0b1016] bg-ok" />}</span>
          <span className="min-w-0"><b className="block truncate font-normal text-white">{s.name}{s.uid === me && <small className="text-dim"> (YOU)</small>}</b><small className="text-[9.5px] tracking-[1px] text-dim">{s.role.replace("_", " ").toUpperCase()}</small></span></div></td>
        <td>{hub && web ? <Chip c="var(--color-cyan)">HUB + WEB</Chip> : hub ? <Chip c="var(--color-cyan)">HUB</Chip> : web ? <Chip c="#f59e0b">TERMINAL</Chip> : <span className="text-dim">—</span>}</td>
        <td className={on ? "text-[#c6d0da]" : "text-dim"}>{on ? (s.state === "dnd" ? s.note || "DND" : pageName(s.page) || (hub ? "Hub" : "Terminal")) : u.lastISO ? `last seen ${ago(u.lastISO)}` : "not seen yet"}</td>
        <td><b className="font-head text-[13px] font-normal text-white">{hm(u.weekMins)}</b><small className="block text-[10px] text-dim">{u.days}/7 days</small></td>
        <td><div className="flex h-[26px] items-end justify-end gap-[3px]">{u.bars.map((m, i) => <i key={i} title={`${["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"][(new Date().getDay() + 6 + i + 1) % 7]} · ${hm(m)}`}
          className={`w-2 ${m ? "bg-gradient-to-t from-cyan/25 to-cyan" : "bg-white/[.07]"}`} style={{ height: m ? Math.max(4, Math.round((m / max) * 26)) : 3 }} />)}</div></td></tr>)}
        {!shown.length && <tr><td colSpan={5} className="py-4 text-center text-dim">NOBODY HERE.</td></tr>}</tbody></table>
    <div className="mt-2 text-[10.5px] tracking-[1px] text-dim">THIS WEEK: <b className="font-normal text-white">{hm(total)}</b> TOTAL{top && top.u.weekMins ? <> · MOST ACTIVE: <b className="font-normal text-white">{top.s.name}</b></> : null} · AVERAGE <b className="font-normal text-white">{hm(Math.round(total / Math.max(1, rows.length)))}</b> PER STAFF
      <button type="button" onClick={() => onPage("panel-hubaccess")} className="ml-2 text-cyan hover:underline">HUB ACCESS ▸</button></div>
  </div>;
}
const Chip = ({ c, children }: { c: string; children: React.ReactNode }) => <span className="border px-1 text-[9px] tracking-[1.5px]" style={{ color: c, borderColor: `color-mix(in srgb, ${c} 45%, transparent)` }}>{children}</span>;

/* ───────── DIGITAL CLOCKS (approved mock B, 19 Nov) ───────── */
const ZONES: [string, string][] = [["PST", "America/Los_Angeles"], ["CST", "America/Chicago"], ["EST", "America/New_York"], ["UK", "Europe/London"], ["EU", "Europe/Paris"]];
const clock = (now: number, tz: string) => new Date(now).toLocaleTimeString("en-GB", { timeZone: tz, hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
const wday = (now: number, tz: string) => new Date(now).toLocaleDateString("en-GB", { timeZone: tz, weekday: "short" });
const abbr = (now: number, tz: string) => new Intl.DateTimeFormat("en-US", { timeZone: tz, timeZoneName: "short" }).formatToParts(new Date(now)).find((x) => x.type === "timeZoneName")?.value ?? tz;
const hourIn = (now: number, tz: string) => Number(new Date(now).toLocaleString("en-GB", { timeZone: tz, hour: "2-digit", hourCycle: "h23" }));
const sameOffset = (a: string, b: string, now: number) => { try { return clock(now, a) === clock(now, b) && wday(now, a) === wday(now, b); } catch { return false; } };
function Clocks({ staff, me, now }: { staff: Summary["staff"]; me: string; now: number }) {
  const mine = myTz();
  const ORDER = { online: 0, dnd: 1, offline: 2 } as const;
  const list = staff.filter((x) => x.tz && x.uid !== me).sort((a, b) => ORDER[a.state] - ORDER[b.state] || a.name.localeCompare(b.name)).slice(0, 12);
  return (<div className="flex h-full flex-col">
    <div className="grid grid-cols-5 border-b border-cyan/10">{ZONES.map(([l, tz], i) => { const you = sameOffset(tz, mine, now);
      return <div key={l} className={`border-r border-white/5 px-1 py-2 text-center last:border-0 ${i === 0 ? "bg-cyan/[.06]" : ""}`} title={tz}>
        <small className={`block text-[9.5px] tracking-[1.5px] ${i === 0 ? "text-cyan" : "text-dim"}`}>{i === 0 ? "★ " : ""}{l}{you ? " · YOU" : ""}</small>
        <b className="block font-mono text-[21px] leading-tight text-white">{clock(now, tz)}</b><small className="text-[10px] text-dim">{wday(now, tz)}</small></div>; })}</div>
    <div className="min-h-0 flex-1 overflow-auto">{list.map((x) => { const h = hourIn(now, x.tz!), night = h < 7 || h >= 23;
      return <div key={x.uid} className="flex items-center gap-2.5 border-b border-white/[.04] px-1 py-1.5 text-[12px]">
        <i className="h-2 w-2 shrink-0 rounded-full" style={{ background: STATE[x.state].color }} title={STATE[x.state].label} />
        <span className="min-w-0 flex-1 truncate text-[#dfe7ee]">{x.name}<small className="ml-1.5 text-[10.5px] text-dim">{abbr(now, x.tz!)}</small></span>
        {night && <span className="text-[10px] text-amber" title="Night time for them">☾</span>}
        <b className="font-mono text-[14px] text-white">{clock(now, x.tz!)}</b></div>; })}
      {!list.length && <Empty t="STAFF TIMES APPEAR WHEN THEY NEXT OPEN THE HUB OR TERMINAL" />}</div>
  </div>);
}
