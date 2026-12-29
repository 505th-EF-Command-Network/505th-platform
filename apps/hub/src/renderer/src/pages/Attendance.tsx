import { askBox } from "../components/Confirm";
import { useCallback, useEffect, useMemo, useState } from "react";
import type { AttEvent, AttPerson, AttRoll, Attendance as AttData } from "../../../preload/api";
import { FileWindow, memberName, rankOrder } from "./Personnel";

/**
 * ATTENDANCE TRACKER in the app — same as the Terminal's attendance-tracker.js:
 * TRACKER / NEW EVENT / HISTORY · online-now strip · 5 stats · op list by month · roll call by platoon
 * (click THIS OP to cycle ✓ → E → –, excused reason, tick all signed up, clear) · rename / delete · LOCK / UNLOCK (Staff NCO+).
 * ZEUS (29 Dec): who ran the op, picked in NEW EVENT or RENAME / DATE / ZEUS. A newly picked Zeus is ticked present.
 * Every rule is checked again on the server. App extras: rows slide in, hover glow, live updates.
 */
const TYPE: Record<string, [string, string]> = { main_op: ["OPERATIONS", "#00D9FF"], patrol: ["PATROL", "#22e07a"], training: ["TRAINING", "#f59e0b"], fun_op: ["FUN OP", "#a78bfa"] };
const PLATOONS = ["Command", "1st Platoon", "2nd Platoon", "3rd Platoon", "Force Recon", "Corpsmen", "Pilot", "Awaiting BCT", ""];
const plOrder = (p: string) => { const i = PLATOONS.indexOf(p); return i < 0 ? 99 : i; };
const rateC = (p: number | null) => (p == null ? "#4b5765" : p >= 75 ? "#22e07a" : p >= 50 ? "#f59e0b" : "#ff4d4d");
const rateOf = (u: AttRoll) => (u.opsEligible ? Math.round((u.opsAttended / u.opsEligible) * 100) : null);
const stateOf = (e: AttEvent, uid: string) => (e.attendees.includes(uid) ? "p" : e.excused.includes(uid) ? "e" : "a");
const pgOf = (u: AttRoll) => /^([OE]\d+)/.exec(u.rank)?.[1] ?? "";
const fmtD = (d: string, o: Intl.DateTimeFormatOptions) => { const x = new Date(`${d}T12:00:00`); return isNaN(+x) ? "—" : x.toLocaleDateString("en-GB", o).toUpperCase(); };
const today = () => new Date().toLocaleDateString("en-CA", { timeZone: "Europe/London" });
const inp = "border border-cyan/25 bg-[#07111b] px-2.5 py-2 text-[12.5px] text-white outline-none focus:border-cyan [color-scheme:dark]";

export function Attendance(p: { onPage: (id: string) => void; me?: string }) {
  const [d, setD] = useState<AttData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<"t" | "n">("t");
  const [cur, setCur] = useState<string | null>(null);
  const [eq, setEq] = useState("");
  const [q, setQ] = useState("");
  const [flt, setFlt] = useState<"ALL" | "P" | "A" | "S">("ALL");
  const [toast, setToast] = useState<[string, boolean] | null>(null);
  const [busy, setBusy] = useState(false);
  // 29 Nov: right-click a member → menu (Present / Excused… / Absent / Open file). Ctrl+click picks several → bulk bar.
  const [ctx, setCtx] = useState<{ x: number; y: number; uids: string[]; name: string; signed: string } | null>(null);
  const [pick, setPick] = useState<string[]>([]);
  const [exc, setExc] = useState<{ uids: string[]; name: string; reason: string } | null>(null);
  const [file, setFile] = useState<string | null>(null);
  const [head, setHead] = useState<{ title: string; date: string; type: string; zeus?: string[]; was?: string } | null>(null);
  const [nf, setNf] = useState({ mode: "discord", ce: "", title: "", date: today(), type: "main_op", tickGoing: true, zeus: [] as string[] });

  const load = useCallback(async () => {
    const r = await window.cn.hub.attendance();
    if ("error" in r) setError(r.error); else { setD(r); setError(null); }
  }, []);
  useEffect(() => {
    void load();
    let t: ReturnType<typeof setTimeout> | undefined;
    const off = window.cn.net.onTopic((x) => { if (["attendance_events", "users", "community_events", "presence_sessions"].includes(x)) { clearTimeout(t); t = setTimeout(() => void load(), 300); } });
    return () => { off(); clearTimeout(t); };
  }, [load]);
  useEffect(() => { if (!toast) return; const t = setTimeout(() => setToast(null), 3500); return () => clearTimeout(t); }, [toast]);
  useEffect(() => { if (d && !cur && d.events[0]) setCur(d.events[0].id); }, [d, cur]);

  const run = async (body: Record<string, unknown>, quiet = false) => {
    setBusy(true);
    const r = await window.cn.hub.attendanceAction(body);
    setBusy(false);
    if (r.error) setToast([r.error, false]); else if (!quiet && r.msg) setToast([r.msg.toUpperCase(), true]);
    await load();
    return r;
  };
  /** Click THIS OP: ✓ → E → – (saved straight away, like the Terminal). */
  const cycle = (e: AttEvent, uid: string) => { const s = stateOf(e, uid); setMark(e, uid, s === "a" ? "p" : s === "p" ? "e" : "a"); };
  const setMark = (e: AttEvent, uid: string, next: "p" | "e" | "a") => {
    if (e.locked) return setToast(["EVENT IS LOCKED — UNLOCK TO CORRECT", false]);
    if (stateOf(e, uid) === next) return;
    setD((o) => o && { ...o, events: o.events.map((x) => x.id !== e.id ? x : { ...x, attendees: next === "p" ? [...x.attendees, uid] : x.attendees.filter((y) => y !== uid), excused: next === "e" ? [...x.excused, uid] : x.excused.filter((y) => y !== uid) }) });
    void window.cn.hub.attendanceAction({ action: "set", id: e.id, uid, state: next }).then((r) => { if (r.error) { setToast([r.error, false]); void load(); } });
  };

  const roll = useMemo(() => (d ? [...d.roll].sort((a, b) => plOrder(a.platoon) - plOrder(b.platoon) || rankOrder(a.rank) - rankOrder(b.rank)) : []), [d]);
  if (error && !d) return <main className="grid flex-1 place-items-center text-[13px] text-bad">⚠ {error}</main>;
  if (!d) return <main className="grid flex-1 place-items-center text-[12px] tracking-[2px] text-dim">LOADING…</main>;

  const e = d.events.find((x) => x.id === cur) ?? null;
  const ym = new Date().toLocaleDateString("en-CA", { timeZone: "America/Los_Angeles" }).slice(0, 7); // unit month = Pacific time (30 Nov 2026)
  const tA = roll.reduce((s, u) => s + u.opsAttended, 0), tE = roll.reduce((s, u) => s + u.opsEligible, 0);
  const all = tE ? Math.round((tA / tE) * 100) : 0;
  const ml = d.events.filter((x) => x.locked && x.date.startsWith(ym));
  const mRate = ml.length && roll.length ? Math.round((ml.reduce((s, x) => s + x.attendees.length, 0) / (ml.length * roll.length)) * 100) : null;
  const open = d.events.filter((x) => !x.locked).length;
  const byId = new Map(roll.map((u) => [u.id, u]));
  const pById = new Map((d.people ?? []).map((x) => [x.id, x]));
  /** Current name; the saved name only if the member was removed. */
  const zeusText = (x: AttEvent) => (x.zeus ?? []).map((z) => { const m = pById.get(z.uid); return m ? memberName(m) : z.name; }).join(", ");
  const chip = (on: boolean) => `border px-3 py-1.5 text-[11px] tracking-[1.5px] ${on ? "border-cyan bg-cyan/10 text-cyan" : "border-cyan/20 text-dim hover:border-cyan/50"}`;

  return (
    <main className="min-w-0 flex-1 overflow-auto px-6 py-5" aria-label="Attendance Tracker">
      <div className="mb-3 flex items-center gap-2">
        <h1 className="m-0 font-head text-[24px] font-bold tracking-[4px] text-cyan">ATTENDANCE TRACKER</h1>
        <div className="flex-1" />
        <button type="button" aria-pressed={tab === "t"} onClick={() => setTab("t")} className={chip(tab === "t")}>▣ TRACKER</button>
        <button type="button" aria-pressed={tab === "n"} onClick={() => setTab("n")} className={chip(tab === "n")}>＋ NEW EVENT</button>
        <button type="button" onClick={() => p.onPage("panel-att-history")} className={chip(false)}>▤ HISTORY</button>
      </div>
      <div aria-live="polite" className="mb-3 flex flex-wrap items-center gap-2 border border-cyan/15 bg-[#0b1016] px-3 py-1.5 text-[11px]">
        <span className="tracking-[2px] text-dim">ONLINE NOW</span>
        {d.online.map((id) => byId.get(id)).filter(Boolean).map((u) => <span key={u!.id} className="border border-ok/40 px-1.5 text-ok">● {memberName(u!)}</span>)}
        {!d.online.length && <span className="text-dimmer">—</span>}
        <div className="flex-1" /><span className="text-ok">✓ SAVES AUTOMATICALLY</span>
      </div>

      {tab === "n" ? (
        <section className="rise max-w-[760px] border border-cyan/15 bg-[#0b1016] p-4">
          <b className="font-head tracking-[3px] text-cyan">＋ NEW ATTENDANCE EVENT</b>
          <div className="mt-3 flex gap-1.5">
            <button type="button" aria-pressed={nf.mode === "discord"} onClick={() => setNf({ ...nf, mode: "discord" })} className={chip(nf.mode === "discord")}>FROM A DISCORD EVENT</button>
            <button type="button" aria-pressed={nf.mode === "blank"} onClick={() => setNf({ ...nf, mode: "blank", ce: "" })} className={chip(nf.mode === "blank")}>BLANK</button>
          </div>
          {nf.mode === "discord" && <>
            <label htmlFor="nf_ce" className="mb-1 mt-3 block text-[10px] tracking-[2px] text-dim">PICK EVENT</label>
            <select id="nf_ce" value={nf.ce} className={`${inp} w-full`} onChange={(x) => { const c = d.discord.find((y) => y.id === x.target.value); setNf({ ...nf, ce: x.target.value, title: c?.title ?? nf.title, date: c ? new Date(c.startAtISO).toLocaleDateString("en-CA", { timeZone: "America/Los_Angeles" }) : nf.date, /* 1 Dec: unit date = PST */ type: c && TYPE[c.type] ? c.type : nf.type }); }}>
              <option value="">{d.discord.length ? "— pick —" : "No Discord events without an attendance sheet"}</option>
              {d.discord.map((c) => <option key={c.id} value={c.id}>{c.title} — {new Date(c.startAtISO).toLocaleDateString("en-GB", { weekday: "short", day: "2-digit", month: "short", timeZone: "America/Los_Angeles" })} · {c.going} attending</option>)}
            </select>
          </>}
          <div className="mt-3 grid grid-cols-3 gap-2.5">
            <div><label htmlFor="nf_t" className="mb-1 block text-[10px] tracking-[2px] text-dim">TITLE</label><input id="nf_t" maxLength={120} value={nf.title} onChange={(x) => setNf({ ...nf, title: x.target.value })} className={`${inp} w-full`} /></div>
            <div><label htmlFor="nf_d" className="mb-1 block text-[10px] tracking-[2px] text-dim">DATE</label><input id="nf_d" type="date" value={nf.date} onChange={(x) => setNf({ ...nf, date: x.target.value })} className={`${inp} w-full`} /></div>
            <div><label htmlFor="nf_y" className="mb-1 block text-[10px] tracking-[2px] text-dim">TYPE</label><select id="nf_y" value={nf.type} onChange={(x) => setNf({ ...nf, type: x.target.value })} className={`${inp} w-full`}>{Object.entries(TYPE).map(([k, [l]]) => <option key={k} value={k}>{l}</option>)}</select></div>
          </div>
          {d.people && <ZeusPick id="nf_z" people={d.people} ids={nf.zeus} onChange={(zeus) => setNf({ ...nf, zeus })} />}
          {nf.mode === "discord" && nf.ce && <label className="mt-3 flex items-center gap-2 text-[12px] text-[#c6d0da]"><input type="checkbox" checked={nf.tickGoing} onChange={(x) => setNf({ ...nf, tickGoing: x.target.checked })} className="accent-cyan" /> Tick the {d.discord.find((c) => c.id === nf.ce)?.going ?? 0} people who signed up "Going" as present to start with</label>}
          <div className="mt-4 flex justify-end gap-2">
            <button type="button" onClick={() => setTab("t")} className="border border-cyan/25 px-3 py-2 text-[11px] tracking-[1.5px] text-dim">CANCEL</button>
            <button type="button" disabled={busy} onClick={async () => { const r = await run({ action: "create", ce: nf.mode === "discord" && nf.ce ? nf.ce : undefined, title: nf.title, date: nf.date, type: nf.type, tickGoing: nf.tickGoing, zeus: nf.zeus }); if (r.ok) { setCur(r.id ?? null); setHead(null); setTab("t"); setNf({ mode: "discord", ce: "", title: "", date: today(), type: "main_op", tickGoing: true, zeus: [] as string[] }); } }}
              className="border border-gold bg-gold px-4 py-2 text-[11px] font-bold tracking-[1.5px] text-black disabled:opacity-40">CREATE</button>
          </div>
        </section>
      ) : <>
        <div className="mb-3 grid grid-cols-5 gap-2">
          {([[`${all}%`, "UNIT RATE (ALL TIME)", rateC(all)], [ml.length, "OPS THIS MONTH", "#fff"], [mRate == null ? "—" : `${mRate}%`, "THIS MONTH", rateC(mRate)],
            [roll.filter((u) => u.attendance >= 3).length, "MEMBERS AT 3/3", "#fff"], [open, "NOT LOCKED", open ? "#f59e0b" : "#fff"]] as [string | number, string, string][]).map(([v, l, c]) => (
            <div key={l} className="border border-cyan/15 bg-[#0b1016] px-3.5 py-2.5"><b className="block font-head text-[22px]" style={{ color: c }}>{v}</b><span className="text-[10px] tracking-[2px] text-dim">{l}</span></div>
          ))}
        </div>
        <div className="grid gap-3" style={{ gridTemplateColumns: "300px 1fr" }}>
          <aside className="self-start border border-cyan/15 bg-[#0b1016]">
            <div className="p-2"><input value={eq} onChange={(x) => setEq(x.target.value)} placeholder="Search ops or Zeus…" aria-label="Search events or Zeus" className={`${inp} w-full`} /></div>
            <div className="max-h-[calc(100vh-330px)] overflow-auto">
              {(() => { let last = ""; return d.events.filter((x) => `${x.title} ${zeusText(x)}`.toLowerCase().includes(eq.toLowerCase())).map((x) => {
                const mon = fmtD(x.date, { month: "long", year: "numeric" }); const showMon = mon !== last; last = mon;
                const [tl, tc] = TYPE[x.type] ?? [x.type.toUpperCase(), "#9fb3c4"];
                const pr = roll.length ? Math.round((x.attendees.length / roll.length) * 100) : 0;
                return (<div key={x.id}>
                  {showMon && <div className="px-3 pb-1 pt-2.5 text-[10px] tracking-[2px] text-dim">{mon}</div>}
                  <button type="button" onClick={() => { setCur(x.id); setHead(null); }} aria-current={x.id === cur}
                    className={`flex w-full items-center gap-2 border-l-[3px] px-3 py-2 text-left hover:bg-cyan/5 ${x.id === cur ? "border-cyan bg-cyan/10" : "border-transparent"}`}>
                    <span className="min-w-0 flex-1"><b className="block truncate text-[13px] text-white">{x.title}</b>
                      <small className="text-[10.5px] text-dim">{fmtD(x.date, { weekday: "short", day: "2-digit" })} · <span style={{ color: tc }}>{tl}</span>{x.linked ? ` · ${x.linked.signups.filter((s) => s.going).length} SIGNED UP` : ""}</small>
                      {zeusText(x) && <small title={`Zeus: ${zeusText(x)}`} className="block truncate text-[10.5px] text-gold">⚡ {zeusText(x)}</small>}</span>
                    <small className="text-[11px]" style={{ color: x.locked ? rateC(pr) : "#22e07a" }}>{x.locked ? `${pr}%` : "OPEN"}</small>
                  </button></div>); }); })()}
              {!d.events.length && <p className="py-8 text-center text-[11px] tracking-[2px] text-dimmer">NO EVENTS YET</p>}
            </div>
          </aside>
          <section className="min-w-0 border border-cyan/15 bg-[#0b1016]">
            {!e ? <p className="py-16 text-center text-[11px] tracking-[2px] text-dimmer">PICK AN EVENT, OR ＋ NEW EVENT TO START ROLL CALL</p> : (() => {
              const [tl, tc] = TYPE[e.type] ?? [e.type.toUpperCase(), "#9fb3c4"];
              const cnt = { p: 0, e: 0, a: 0 };
              roll.forEach((u) => cnt[stateOf(e, u.id)]++);
              const turn = roll.length ? Math.round((cnt.p / roll.length) * 100) : 0;
              const su = new Map((e.linked?.signups ?? []).map((s) => [s.uid, s]));
              const going = new Set((e.linked?.signups ?? []).filter((s) => s.going).map((s) => s.uid));
              const prior = d.events.filter((x) => x.locked && x.id !== e.id && x.date <= e.date).slice(0, 3);
              const shown = roll.filter((u) => { if (!memberName(u).toLowerCase().includes(q.toLowerCase())) return false; const s = stateOf(e, u.id); return flt === "ALL" || (flt === "P" && s === "p") || (flt === "A" && s !== "p") || (flt === "S" && going.has(u.id)); });
              let n = 0;
              return (<>
                <div className="flex items-start gap-2 border-b border-cyan/15 px-4 py-3">
                  {head && !e.locked ? (
                    <div className="grid flex-1 grid-cols-3 gap-2">
                      <div><label className="mb-1 block text-[10px] tracking-[2px] text-dim">TITLE</label><input value={head.title} maxLength={120} onChange={(x) => setHead({ ...head, title: x.target.value })} className={`${inp} w-full`} /></div>
                      <div><label className="mb-1 block text-[10px] tracking-[2px] text-dim">DATE</label><input type="date" value={head.date} onChange={(x) => setHead({ ...head, date: x.target.value })} className={`${inp} w-full`} /></div>
                      <div><label className="mb-1 block text-[10px] tracking-[2px] text-dim">TYPE</label><select value={head.type} onChange={(x) => setHead({ ...head, type: x.target.value })} className={`${inp} w-full`}>{Object.entries(TYPE).map(([k, [l]]) => <option key={k} value={k}>{l}</option>)}</select></div>
                      {d.people && head.zeus && <div className="col-span-3"><ZeusPick id="ah_z" people={d.people} ids={head.zeus} saved={e.zeus} onChange={(zeus) => setHead({ ...head, zeus })} /></div>}
                      <div className="col-span-3 flex justify-end gap-2"><button type="button" onClick={() => setHead(null)} className="border border-cyan/25 px-3 py-1.5 text-[11px] text-dim">CANCEL</button>
                        <button type="button" disabled={busy} onClick={async () => { const r = await run({ action: "edit", id: e.id, title: head.title, date: head.date, type: head.type, zeus: head.zeus && head.zeus.join() !== head.was ? head.zeus : undefined /* only when changed, so another person's Zeus change stays */ }); if (r.ok) setHead(null); }} className="border border-gold bg-gold px-3 py-1.5 text-[11px] font-bold text-black">SAVE</button></div>
                    </div>
                  ) : (<>
                    <div className="min-w-0 flex-1"><h2 className="m-0 font-head text-[20px] font-bold tracking-[1px] text-white">{e.title}</h2>
                      <span className="text-[10.5px] tracking-[1px] text-dim">{fmtD(e.date, { weekday: "short", day: "2-digit", month: "short", year: "numeric" })} · <span style={{ color: tc }}>{tl}</span>{zeusText(e) && <span className="text-gold"> · ⚡ ZEUS: {zeusText(e).toUpperCase()}</span>}{e.createdBy ? ` · CREATED BY ${e.createdBy.toUpperCase()}` : ""}{e.linked && <span className="text-ok"> · LINKED TO DISCORD EVENT ✓</span>}</span></div>
                    {!e.locked && <button type="button" onClick={() => setHead({ title: e.title, date: e.date, type: e.type, zeus: d.people ? (e.zeus ?? []).map((z) => z.uid) : undefined, was: (e.zeus ?? []).map((z) => z.uid).join() })} className="border border-cyan/25 px-2.5 py-1.5 text-[10.5px] tracking-[1.5px] text-white hover:border-cyan">✎ RENAME / DATE / ZEUS</button>}
                    <button type="button" disabled={e.locked || busy} title={e.locked ? "Unlock first" : undefined} onClick={async () => { if (await askBox(`DELETE EVENT?\n\n${e.title}\n\nThe roll call for this event is removed. Stats are recounted.`)) void run({ action: "delete", id: e.id }).then((r) => r.ok && setCur(null)); }}
                      className="border border-bad/50 px-2.5 py-1.5 text-[10.5px] tracking-[1.5px] text-bad disabled:opacity-30">🗑 DELETE</button>
                  </>)}
                </div>
                <div className="grid grid-cols-4 border-b border-cyan/15 text-center">
                  {([[cnt.p, "✓ PRESENT", "#22e07a"], [cnt.e, "E EXCUSED", "#f59e0b"], [cnt.a, "– ABSENT", "#fff"], [`${turn}%`, "TURNOUT", rateC(turn)]] as [string | number, string, string][]).map(([v, l, c]) => (
                    <div key={l} className="border-r border-cyan/10 py-2.5 last:border-0"><b className="block font-head text-[22px]" style={{ color: c }}>{v}</b><span className="text-[10px] tracking-[2px] text-dim">{l}</span></div>))}
                </div>
                <div className="flex flex-wrap items-center gap-1.5 px-4 py-2.5">
                  <input value={q} onChange={(x) => setQ(x.target.value)} placeholder="Find member…" aria-label="Find member" className={`${inp} w-[180px] py-1.5`} />
                  {([["ALL", `ALL ${roll.length}`], ["P", "PRESENT"], ["A", "ABSENT"], ...(e.linked ? [["S", `SIGNED UP ${going.size}`]] : [])] as [typeof flt, string][]).map(([k, l]) => (
                    <button key={k} type="button" aria-pressed={flt === k} onClick={() => setFlt(k)} className={chip(flt === k)} style={k === "S" && flt !== k ? { color: "#a78bfa" } : undefined}>{l}</button>))}
                  <div className="flex-1" />
                  {e.linked && <button type="button" disabled={e.locked || busy} onClick={() => void run({ action: "tickgoing", id: e.id })} className="border border-cyan/25 px-2.5 py-1.5 text-[10.5px] tracking-[1.5px] text-white disabled:opacity-30">✓ TICK ALL SIGNED UP ({going.size})</button>}
                  <button type="button" disabled={e.locked || busy} onClick={async () => { if (await askBox("Clear everyone back to absent?")) void run({ action: "clear", id: e.id }); }} className="border border-cyan/25 px-2.5 py-1.5 text-[10.5px] tracking-[1.5px] text-white disabled:opacity-30">CLEAR ALL</button>
                </div>
                <table className="w-full border-collapse text-[13px]">
                  <thead><tr className="text-left text-[10px] tracking-[2px] text-cyan">{["MEMBER", "SQUAD", "DISCORD SIGN-UP", "LAST 3 OPS", "THIS OP"].map((h) => <th key={h} className="border-y border-cyan/15 px-3 py-2 font-normal">{h}</th>)}</tr></thead>
                  <tbody>
                    {PLATOONS.map((pl) => { const g = shown.filter((u) => u.platoon === pl); if (!g.length) return null; return [
                      <tr key={`g${pl}`}><td colSpan={5} className="bg-black/30 px-3 py-1.5 font-head text-[12px] font-bold tracking-[2px] text-white">{(pl || "NO PLATOON").toUpperCase()} <small className="ml-2 font-mono text-[10px] font-normal text-dim">{g.filter((u) => stateOf(e, u.id) === "p").length} / {g.length} PRESENT</small></td></tr>,
                      ...g.map((u) => { const s = stateOf(e, u.id), r = rateOf(u), sg = su.get(u.id);
                        const [bl, bc] = s === "p" ? ["✓ PRESENT", "#22e07a"] : s === "e" ? ["E EXCUSED", "#f59e0b"] : ["– ABSENT", "#7d8a99"];
                        return (
                          <tr key={u.id} className={`rise rrow ${pick.includes(u.id) ? "outline outline-2 -outline-offset-2 outline-cyan" : ""}`} style={{ animationDelay: `${Math.min(n++, 40) * 0.012}s`, cursor: "context-menu" }}
                            onClick={(ev) => { if (!(ev.ctrlKey || ev.metaKey)) return; ev.preventDefault(); setPick((o) => (o.includes(u.id) ? o.filter((x) => x !== u.id) : [...o, u.id])); }}
                            onContextMenu={(ev) => { ev.preventDefault(); const many = pick.length > 1 && pick.includes(u.id); setCtx({ x: ev.clientX, y: ev.clientY, uids: many ? pick : [u.id], name: many ? `${pick.length} members` : memberName(u), signed: many ? "" : sg ? sg.label : "" }); }}>
                            <td className="border-b border-cyan/10 px-3 py-1.5"><b className="text-white">{memberName(u)}</b> {pgOf(u) && <span className="ml-1 border border-cyan/30 px-1 text-[9.5px] text-cyan">{pgOf(u)}</span>} <span className="ml-1 text-[11px]" style={{ color: rateC(r) }}>{r == null ? "—" : `${r}%`}</span></td>
                            <td className="border-b border-cyan/10 px-3 text-[11px] text-dim">{u.squad || "—"}</td>
                            <td className="border-b border-cyan/10 px-3 text-[12px]">{sg ? <span style={{ color: sg.going ? "#a78bfa" : "#7d8a99" }}>{sg.label}{sg.waiting ? " ⏳" : ""}</span> : <span className="text-dimmer">—</span>}</td>
                            <td className="border-b border-cyan/10 px-3 text-[12px]">{prior.length ? prior.map((x, i) => { const t = stateOf(x, u.id); return <span key={i} className="mr-1.5" style={{ color: t === "p" ? "#22e07a" : t === "e" ? "#f59e0b" : "#4b5765" }}>{t === "p" ? "✓" : t === "e" ? "E" : "–"}</span>; }) : <span className="text-dimmer">—</span>}</td>
                            <td className="border-b border-cyan/10 px-3 py-1">
                              <button type="button" disabled={e.locked} onClick={(ev) => { if (ev.ctrlKey || ev.metaKey) return; cycle(e, u.id); }}
                                onKeyDown={(ev) => { if ((ev.shiftKey && ev.key === "F10") || ev.key === "ContextMenu") { ev.preventDefault(); const r = ev.currentTarget.getBoundingClientRect(); setCtx({ x: r.left, y: r.bottom, uids: [u.id], name: memberName(u), signed: sg ? sg.label : "" }); } }}
                                aria-label={`${memberName(u)}: ${bl} — click to change, Shift+F10 for more`} className="min-w-[96px] border px-2 py-1 text-[10.5px] tracking-[1.5px] disabled:opacity-60" style={{ color: bc, borderColor: bc }}>{bl}</button>
                              {s === "e" && <input defaultValue={e.excusedReasons[u.id] ?? ""} disabled={e.locked} maxLength={60} placeholder="Reason (optional)" aria-label={`Reason for ${memberName(u)}`}
                                onBlur={(x) => { if (x.target.value !== (e.excusedReasons[u.id] ?? "")) void run({ action: "reason", id: e.id, uid: u.id, reason: x.target.value }, true); }} className="ml-2 w-[160px] border border-cyan/20 bg-black/40 px-2 py-1 text-[11px] text-white" />}
                            </td>
                          </tr>); })]; })}
                    {!shown.length && <tr><td colSpan={5} className="py-8 text-center text-[11px] tracking-[2px] text-dimmer">NOBODY MATCHES</td></tr>}
                  </tbody>
                </table>
                <p className="px-4 py-2 text-[11px] text-dim">Click THIS OP to cycle ✓ → E → –, or <b className="text-[#c6d0da]">right-click</b> a member for the menu (Ctrl+click to pick several). Excused can have a short reason. Changes save as you go until you LOCK.</p>
                {ctx && <AttMenu ctx={ctx} locked={e.locked} onClose={() => setCtx(null)} onFile={() => { setFile(ctx.uids[0]!); setCtx(null); }}
                  onMark={(k) => { const c = ctx; setCtx(null); if (k === "e+") return setExc({ uids: c.uids, name: c.name, reason: "" }); c.uids.forEach((id) => setMark(e, id, k)); setPick([]); setToast([`${k === "p" ? "✓ PRESENT" : k === "e" ? "E EXCUSED" : "– ABSENT"} · ${c.name.toUpperCase()}`, true]); }} />}
                {pick.length > 1 && <div className="fixed bottom-5 left-1/2 z-40 flex -translate-x-1/2 items-center gap-2 border border-cyan bg-[#0a1018] px-3 py-2 text-[11px] tracking-[1.5px]">
                  <b className="mr-1 text-white">{pick.length} SELECTED</b>
                  {([["p", "✓ PRESENT", "#22e07a"], ["e+", "E EXCUSED…", "#f59e0b"], ["a", "– ABSENT", "#7d8a99"]] as const).map(([k, l, c]) => <button key={k} type="button" disabled={e.locked} onClick={() => { if (k === "e+") return setExc({ uids: pick, name: `${pick.length} members`, reason: "" }); pick.forEach((id) => setMark(e, id, k)); setToast([`${l} · ${pick.length} MEMBERS`, true]); setPick([]); }} className="border px-2.5 py-1 disabled:opacity-40" style={{ color: c, borderColor: `${c}99` }}>{l}</button>)}
                  <button type="button" aria-label="Clear selection" onClick={() => setPick([])} className="border border-white/20 px-2 py-1 text-dim">✕</button></div>}
                {exc && <div className="fixed inset-0 z-50 grid place-items-center bg-black/70" role="dialog" aria-modal="true" aria-label="Excused" onKeyDown={(x) => x.key === "Escape" && setExc(null)}>
                  <form className="w-[400px] border border-amber bg-panel p-5" onSubmit={(x) => { x.preventDefault(); const r = exc.reason.trim(); exc.uids.forEach((id) => { setMark(e, id, "e"); if (r) void run({ action: "reason", id: e.id, uid: id, reason: r }, true); }); setToast([`E EXCUSED · ${exc.name.toUpperCase()}`, true]); setExc(null); setPick([]); }}>
                    <h2 className="m-0 font-head text-[17px] tracking-[3px] text-amber">E EXCUSED</h2><p className="mt-1 text-[12.5px] text-[#c6d0da]">{exc.name}</p>
                    <label htmlFor="excR" className="mb-1 mt-3 block text-[10px] tracking-[1.5px] text-dim">REASON (OPTIONAL · STAFF ONLY)</label>
                    <input id="excR" autoFocus maxLength={60} value={exc.reason} onChange={(x) => setExc({ ...exc, reason: x.target.value })} placeholder="e.g. LOA, work, told staff before" className="w-full border border-white/15 bg-[#070a0f] px-2.5 py-1.5 text-[12.5px] outline-none focus:border-amber" />
                    <div className="mt-4 flex justify-end gap-2"><button type="button" onClick={() => setExc(null)} className="border border-white/20 px-3 py-1.5 text-[10.5px] tracking-[1.5px] text-dim">CANCEL</button>
                      <button type="submit" className="border border-amber px-3 py-1.5 text-[10.5px] font-semibold tracking-[1.5px] text-amber">MARK EXCUSED</button></div></form></div>}
                <div className={`flex items-center gap-3 border-t px-4 py-3 text-[11px] ${e.locked ? "border-ok/40 bg-ok/5" : "border-gold/40 bg-gold/5"}`}>
                  {!d.canLock ? <span className="text-dim">🔒 LOCK / UNLOCK: STAFF NCO AND ABOVE</span>
                    : e.locked ? <><span className="flex-1 text-ok">🔒 LOCKED — PERMANENT RECORD, STATS COUNTED{e.lockedBy ? ` · BY ${e.lockedBy.toUpperCase()}` : ""}. UNLOCK TO FIX, THEN LOCK AGAIN.</span>
                        <button type="button" disabled={busy} onClick={async () => { if (await askBox(`UNLOCK THIS EVENT?\n\n${e.title}\n\nYou can then correct it. Lock it again afterwards so stats are recounted.`)) void run({ action: "unlock", id: e.id }); }} className="border border-cyan/40 px-3 py-2 tracking-[1.5px] text-white">🔓 UNLOCK TO CORRECT</button></>
                    : <><span className="flex-1 text-[#c6d0da]">🔒 LOCK recounts everyone's stats from all locked ops: {cnt.p} present → +1 op attended · everyone → +1 op eligible · ATT this month updates · unlock any time to fix</span>
                        <button type="button" disabled={busy} onClick={async () => { if (await askBox(`LOCK ATTENDANCE?\n\n${e.title}\n\n${e.attendees.length} present. This finalises the event and recounts every member's stats.`)) void run({ action: "lock", id: e.id }); }} className="border border-gold bg-gold px-4 py-2 font-bold tracking-[1.5px] text-black">{busy ? "◷ WORKING…" : "🔒 LOCK EVENT"}</button></>}
                </div>
              </>);
            })()}
          </section>
        </div>
      </>}
      {file && <FileWindow id={file} me={p.me ?? ""} onClose={() => setFile(null)} />}
      {toast && <div role="status" className={`fixed bottom-4 left-1/2 z-50 -translate-x-1/2 border bg-panel px-4 py-2 text-[12px] tracking-[1.5px] ${toast[1] ? "border-ok text-ok" : "border-bad text-bad"}`}>{toast[1] ? "✓ " : "⚠ "}{toast[0]}</div>}
    </main>
  );
}

/** Who zeused: chips + a member list by platoon (also Reserves and retired, for old ops). Max 5. */
const ZEUS_MAX = 5;
const Z_GROUPS = [...PLATOONS.filter(Boolean), "No platoon", "Reserves", "Retired"];
function ZeusPick(p: { id: string; people: AttPerson[]; ids: string[]; saved?: AttEvent["zeus"]; onChange: (ids: string[]) => void }) {
  const nameOf = (id: string) => { const m = p.people.find((x) => x.id === id); return m ? memberName(m) : savedName(id); };
  const savedName = (id: string) => p.saved?.find((z) => z.uid === id)?.name ?? "Former member";
  const free = p.people.filter((x) => !p.ids.includes(x.id)).sort((a, b) => rankOrder(a.rank) - rankOrder(b.rank) || memberName(a).localeCompare(memberName(b)));
  const groups = [...new Set(free.map((x) => x.group))].sort((a, b) => (Z_GROUPS.indexOf(a) + 1 || 99) - (Z_GROUPS.indexOf(b) + 1 || 99));
  const full = p.ids.length >= ZEUS_MAX;
  return (
    <div className="mt-3">
      <label htmlFor={p.id} className="mb-1 block text-[10px] tracking-[2px] text-dim">ZEUS (OPTIONAL)</label>
      <div className="flex flex-wrap items-center gap-1.5">
        {p.ids.map((id) => (
          <span key={id} className="inline-flex h-[34px] items-center gap-1 border border-gold/50 pl-2.5 pr-1 text-[12px] text-gold">⚡ {nameOf(id)}
            <button type="button" aria-label={`Remove ${nameOf(id)} as Zeus`} onClick={() => { p.onChange(p.ids.filter((x) => x !== id)); document.getElementById(p.id)?.focus(); }} className="h-6 w-6 text-[#c6d0da] hover:text-bad">✕</button></span>))}
        <select id={p.id} value="" disabled={full} onChange={(x) => x.target.value && p.onChange([...p.ids, x.target.value])} className={`${inp} w-[260px]`}>
          <option value="">{full ? `Maximum ${ZEUS_MAX}` : p.ids.length ? "＋ Add another Zeus…" : "— pick who zeused —"}</option>
          {groups.map((g) => <optgroup key={g} label={g}>{free.filter((x) => x.group === g).map((x) => <option key={x.id} value={x.id}>{memberName(x)}</option>)}</optgroup>)}
        </select>
      </div>
    </div>);
}

/** Right-click menu for a roll-call row (29 Nov). Keys: P present · E excused · A absent · Esc close · ↑↓ move. */
function AttMenu(p: { ctx: { x: number; y: number; uids: string[]; name: string; signed: string }; locked: boolean; onClose: () => void; onMark: (k: "p" | "e" | "e+" | "a") => void; onFile: () => void }) {
  const [pos, setPos] = useState({ x: p.ctx.x, y: p.ctx.y });
  useEffect(() => {
    const el = document.getElementById("attMenu");
    if (el) { setPos({ x: Math.min(p.ctx.x, innerWidth - el.offsetWidth - 8), y: Math.min(p.ctx.y, innerHeight - el.offsetHeight - 8) }); el.querySelector("button")?.focus(); }
    const off = (ev: MouseEvent) => { if (!(ev.target as HTMLElement).closest("#attMenu")) p.onClose(); };
    const key = (ev: KeyboardEvent) => {
      if (ev.key === "Escape") return p.onClose();
      const k = { p: "p", e: "e+", a: "a", c: "a" }[ev.key.toLowerCase()] as "p" | "e+" | "a" | undefined;
      if (k && !p.locked) { ev.preventDefault(); p.onMark(k); }
      if (ev.key === "ArrowDown" || ev.key === "ArrowUp") { ev.preventDefault(); const bs = [...document.querySelectorAll<HTMLButtonElement>("#attMenu button:not(:disabled)")], i = bs.indexOf(document.activeElement as HTMLButtonElement); bs[(i + (ev.key === "ArrowDown" ? 1 : bs.length - 1)) % bs.length]?.focus(); }
    };
    setTimeout(() => document.addEventListener("mousedown", off), 0); document.addEventListener("keydown", key);
    return () => { document.removeEventListener("mousedown", off); document.removeEventListener("keydown", key); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const it = "flex w-full items-center gap-2.5 px-3 py-1.5 text-left text-[12.5px] tracking-[1px] text-[#dfe7ee] hover:bg-cyan/10 focus:bg-cyan/10 focus:outline-none disabled:opacity-40";
  const kb = (t: string) => <kbd className="ml-auto border border-white/15 px-1 font-mono text-[10px] text-dim">{t}</kbd>;
  return (
    <div id="attMenu" role="menu" aria-label={`Mark ${p.ctx.name}`} className="fixed z-50 min-w-[230px] border border-cyan bg-[#0a1018] py-1 shadow-[0_10px_30px_rgba(0,0,0,.6)]" style={{ left: pos.x, top: pos.y }}>
      <div className="mb-1 border-b border-white/10 px-3 pb-1.5 pt-1 text-[10.5px] tracking-[1.5px] text-dim">{p.ctx.uids.length > 1 ? "MARK ALL" : "MARK"}<b className="block text-[13px] tracking-[.5px] text-white">{p.ctx.name}</b>
        {p.ctx.uids.length === 1 && !p.ctx.signed && <span className="text-amber">Didn't sign up in Discord</span>}{p.locked && <span className="block text-bad">🔒 Event is locked</span>}</div>
      <button type="button" role="menuitem" disabled={p.locked} onClick={() => p.onMark("p")} className={it}><span className="text-ok">✓</span>Present{kb("P")}</button>
      <button type="button" role="menuitem" disabled={p.locked} onClick={() => p.onMark("e+")} className={it}><span className="text-amber">E</span>Excused…{kb("E")}</button>
      <button type="button" role="menuitem" disabled={p.locked} onClick={() => p.onMark("a")} className={it}><span className="text-dim">–</span>Absent{kb("A")}</button>
      {p.ctx.uids.length === 1 && <><hr className="my-1 border-white/10" /><button type="button" role="menuitem" onClick={p.onFile} className={it}><span>📁</span>Open personnel file</button></>}
    </div>);
}
