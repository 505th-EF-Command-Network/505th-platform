import "./projects.css";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { ProjData, Proj, ProjTask } from "../../../preload/api";
import logo from "../../../../assets/logo.png";
import { askBox } from "../components/Confirm";
import { openPoint, useOpenItem } from "../openItem";

/**
 * WORKSPACE → PROJECT TRACKER v4 (approved mock 2026-12-27). Same data + rules as the website (lib/projects/core.ts).
 * Own menu on the left (scopes + project types), "Main menu" brings back the normal one. NEEDS YOU · status filters · List / Details / Board.
 * Details: tasks + sub-tasks, pictures, discussion (@ tags), links, activity. Right side: information, roadmap, notes, people.
 * Private (owner only) or Invite only. Owner / Editor / Viewer. Alerts in the Hub + Terminal, no Discord DMs.
 */
const PRI = { high: ["▲ HIGH", "#ff4d4d"], med: ["■ MED", "#f59e0b"], low: ["▼ LOW", "#7d8a99"] } as const;
/** label · line colour · text colour · bar colour */
const STAT = { active: ["Active", "var(--ok)", "var(--ok)", "var(--ok)"], planning: ["Planning", "#3a9bd0", "#7cc4ea", "#3a9bd0"], hold: ["On hold", "var(--am)", "var(--am)", "var(--am)"], done: ["Done", "#8b93f8", "#a9affa", "#8b93f8"], cancel: ["Cancelled", "var(--bad)", "var(--bad)", "#7d8a99"] } as const;
type Stat = keyof typeof STAT;
const GROUPS = Object.keys(STAT) as Stat[];
const ROLE = { owner: ["OWNER", "var(--am)"], editor: ["EDITOR", "#00d9ff"], viewer: ["VIEWER", "#93a1b0"], pending: ["PENDING", "var(--am)"] } as const;
const ROAD: Record<string, string> = { staff: "Staff only", surprise: "Surprise, hidden until the reveal", sup: "Patreon only", all: "Everyone" };
const STAGE: Record<string, string> = { done: "Finished", now: "Working on now", next: "Next", later: "Future" };
const TO_STAGE: Record<Stat, string> = { active: "now", planning: "next", hold: "later", done: "done", cancel: "later" };
const SCOPES = { all: "All projects", mine: "My projects", shared: "Shared with me", task: "Assigned to me", star: "Starred" } as const;
type Scope = keyof typeof SCOPES;
/** Types with an Arma class name. */
const MODS = ["Aux Mod", "Weapons", "Custom Armors", "Assets", "Zeus", "Mech Systems", "Mod"];
/** Icon per project type (24 x 24). "*" = filled. */
const ICON: Record<string, string> = {
  "Aux Mod": "M12 5a7 7 0 1 0 0 14a7 7 0 0 0 0-14zM12 9.5a2.5 2.5 0 1 0 0 5a2.5 2.5 0 0 0 0-5zM12 5V2M12 22v-3M5 12H2M22 12h-3M7 7L5 5M19 19l-2-2M17 7l2-2M5 19l2-2",
  Weapons: "*M1 9h14V8h2v1h6v2h-6l-1 1.5h-3L11.5 17H9l1-4.5H7L2.5 16H1z", "Custom Armors": "M8 3l1.5 4h5L16 3l3 2v6l-1.5 2v8h-11v-8L5 11V5zM8.5 13h7M8.5 17h7",
  Assets: "M12 2.5l4.5 2.5v5L12 12.5 7.5 10V5zM6.5 12l4.5 2.5v5L6.5 22 2 19.5v-5zM17.5 12l4.5 2.5v5L17.5 22 13 19.5v-5z", Zeus: "*M13.5 2L5 13.5h6L9.5 22 19 10h-6.5z",
  Website: "M12 2.5a9.5 9.5 0 1 0 0 19a9.5 9.5 0 0 0 0-19zM2.5 12h19M12 2.5c3 2.700 4.300 6 4.300 9.5S15 18.800 12 21.5C9 18.800 7.700 15.5 7.700 12S9 5.200 12 2.5z",
  Hub: "M12 3a2.5 2.5 0 1 0 0 5a2.5 2.5 0 0 0 0-5zM5 16a2.5 2.5 0 1 0 0 5a2.5 2.5 0 0 0 0-5zM19 16a2.5 2.5 0 1 0 0 5a2.5 2.5 0 0 0 0-5zM12 8v5l-5 3.5M12 13l5 3.5",
  "Bot (Cortana)": "M5 8h14v11H5zM12 8V4M9 12.5v2M15 12.5v2M2.5 12v4M21.5 12v4", "Mech Systems": "M8 3h8v6H8zM8 5H4.5v5L2.5 14M16 5h3.5v5l2 4M9.5 9L7 15v6H4M14.5 9L17 15v6h3",
  "Logos & Brand": "M4 20l1-5L16 4l4 4L9 19zM13.5 6.5l4 4", Documentation: "M12 6C9.5 4.300 6 4 3 4.5v14c3-.5 6.5-.2 9 1.5 2.5-1.700 6-2 9-1.5v-14c-3-.5-6.5-.2-9 1.5zM12 6v14",
  Operations: "M5 21V4M5 4h13l-3 4 3 4H5", Training: "M2 9l10-5 10 5-10 5zM6 11.5V17c3 2.5 9 2.5 12 0v-5.5", Recruitment: "M10 4a4 4 0 1 0 0 8a4 4 0 0 0 0-8zM3 21v-2a5 5 0 0 1 5-5h4a5 5 0 0 1 5 5v2M19 8v6M16 11h6", Admin: "M12 3l8 3v6c0 5-3.5 8-8 9.5C7.5 20 4 17 4 12V6z",
  Mod: "M12 2.5l8 4.5v10l-8 4.5-8-4.5V7zM4 7l8 4.5L20 7M12 11.5v10", Other: "*M4 4h6.5v6.5H4zM13.5 4H20v6.5h-6.5zM4 13.5h6.5V20H4zM13.5 13.5H20V20h-6.5z",
};
const UI = { tasks: "M4 4h16v16H4zM8 12l3 3 5-6", pics: "M3 5h18v14H3zM3 16l5-5 4 4 3-3 6 5", talk: "M4 4h16v12H10l-5 4v-4H4z", links: "M10 14l4-4M9 8l3-3a4 4 0 0 1 6 6l-3 3M15 16l-3 3a4 4 0 0 1-6-6l3-3", log: "M12 3a9 9 0 1 0 0 18a9 9 0 0 0 0-18zM12 7v5l4 2",
  info: "M12 3a9 9 0 1 0 0 18a9 9 0 0 0 0-18zM12 11v6M12 7v1", notes: "M5 3h14v18H5zM8.5 8h7M8.5 12h7M8.5 16h5", map: "M3 6l6-3 6 3 6-3v15l-6 3-6-3-6 3zM9 3v15M15 6v15", team: "M9 4a4 4 0 1 0 0 8a4 4 0 0 0 0-8zM2 21v-2a5 5 0 0 1 5-5h4a5 5 0 0 1 5 5v2M16 4.5a4 4 0 0 1 0 7M18 14.5a5 5 0 0 1 4 4.5v2" };
function Ic({ d, s = 20 }: { d: string; s?: number }) { const f = d[0] === "*"; return <svg viewBox="0 0 24 24" width={s} height={s} aria-hidden="true" fill={f ? "currentColor" : "none"} stroke="currentColor" strokeWidth={s > 26 ? 1.7 : 2} strokeLinejoin="round"><path d={f ? d.slice(1) : d} /></svg>; }
const icon = (cat: string) => ICON[cat] ?? ICON.Other!;
const COLS = ["#00d9ff", "#22e07a", "#f59e0b", "#8b93f8", "#f472b6", "#2dd4bf", "#fb923c"];
const today = () => new Date().toLocaleDateString("en-CA", { timeZone: "Europe/London" });
const day = (d: string) => (d ? new Date(`${d}T12:00:00`).toLocaleDateString("en-GB", { day: "numeric", month: "short", ...(d.slice(0, 4) === today().slice(0, 4) ? {} : { year: "numeric" }) }) : "");
const daysTo = (d: string) => Math.round((Date.parse(`${d}T12:00:00Z`) - Date.parse(`${today()}T12:00:00Z`)) / 864e5);
const ago = (iso: string) => { const m = Math.round((Date.now() - Date.parse(iso)) / 60000); return m < 1 ? "now" : m < 60 ? `${m} min` : m < 1440 ? `${Math.round(m / 60)} h` : `${Math.round(m / 1440)} d`; };
const ini = (n: string) => (n.replace(/^[A-Za-z0-9]+\.\s*/, "").replace(/["“”]/g, "").match(/\b\w/g) ?? ["?"]).slice(0, 2).join("").toUpperCase();
const pct = (p: Proj) => { const t = p.tasks.filter((x) => !x.parent); return t.length ? Math.round((t.filter((x) => x.done).length / t.length) * 100) : p.status === "done" ? 100 : 0; };
const closed = (p: Proj) => p.status === "done" || p.status === "cancel";
const lateOf = (p: Proj) => (closed(p) ? 0 : p.tasks.filter((k) => !k.done && k.due && k.due < today()).length);
const dueText = (n: number) => (n < 0 ? `Overdue ${-n} day${n === -1 ? "" : "s"}` : n === 0 ? "Due today" : n === 1 ? "Due tomorrow" : `Due in ${n} days`);
type Draft = { title: string; sub: string; cm: string; tags: string[]; url: string; urlName: string; notes: string | null; was: string };
const EMPTY: Draft = { title: "", sub: "", cm: "", tags: [], url: "", urlName: "", notes: null, was: "" };
type Run = (b: Record<string, unknown>, quiet?: boolean, late?: boolean) => Promise<{ error?: string }>;
const saved = (k: string) => { try { return localStorage.getItem(k); } catch { return null; } };
const keep = (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* storage off */ } };
type View = "list" | "details" | "board";
const kv = (s: Stat) => ({ "--k": STAT[s][1], "--i": STAT[s][2] }) as React.CSSProperties;
const Bar = ({ p }: { p: Proj }) => <span className="pt-pr" aria-hidden="true"><i style={{ width: `${pct(p)}%`, background: STAT[p.status][3] }} /></span>;
const St = ({ s }: { s: Stat }) => <span className="pt-st" style={kv(s)}>{STAT[s][0]}</span>;
const Due = ({ p }: { p: Proj }) => { const n = lateOf(p); return n ? <span className="late">⚠ {n} overdue</span> : <span className={p.deadline && p.deadline < today() && !closed(p) && p.status !== "hold" ? "late" : "mut"}>{p.deadline ? day(p.deadline) : "No date"}</span>; };

export function Projects(o: { onPage: (id: string) => void; own: boolean; onOwn: (own: boolean) => void }) {
  const [d, setD] = useState<ProjData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [view, setViewRaw] = useState<View>(() => { const v = saved("pj:view4"); return v === "list" || v === "board" ? v : "details"; });
  const [scope, setScope] = useState<Scope>("all");
  const [type, setType] = useState("");
  const [stat, setStat] = useState<Stat | "all">("all");
  const [q, setQ] = useState("");
  const [form, setForm] = useState<Partial<Proj> | null>(null);
  const [invite, setInvite] = useState<string | null>(null); // the project the invite window is for
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState<[string, boolean] | null>(null);
  const [allTypes, setAllTypes] = useState(() => saved("pj:types") === "open"); // the list of types in the menu: minimised until you open it
  const [clean, setClean] = useState(false); // the "Clean up" window
  const drafts = useRef(new Map<string, Draft>()); // unfinished text per project
  const detail = useRef<HTMLDivElement>(null);
  const shown = useRef<string | null>(null);
  const setView = (v: View) => { setViewRaw(v); keep("pj:view4", v); };
  const runNo = useRef(0);
  const load = useCallback(async () => {
    const n = ++runNo.current;
    try { const r = await window.cn.hub.projects(); if (n !== runNo.current) return; /* a newer answer is on its way */ if (!r || "error" in r) setError(r?.error ?? "No answer from the app — restart it"); else { setD(r); setError(null); } }
    catch { if (n === runNo.current) setError("This page needs an app restart (close and run npm run hub again)"); }
  }, []);
  useEffect(() => {
    void load();
    let t: ReturnType<typeof setTimeout> | undefined;
    const off = window.cn.net.onTopic((x) => { if (x === "projects_v2" || x === "roadmap") { clearTimeout(t); t = setTimeout(() => void load(), 300); } });
    return () => { off(); clearTimeout(t); };
  }, [load]);
  useEffect(() => { if (!toast || !toast[1]) return; /* problems stay until you close them */ const t = setTimeout(() => setToast(null), 5000); return () => clearTimeout(t); }, [toast]);
  const inScope = (x: Proj, s: Scope) => s === "all" || (s === "mine" ? x.myRole === "owner" : s === "shared" ? x.myRole !== "owner" : s === "star" ? !!x.star : !closed(x) && x.tasks.some((k) => !k.done && k.assigneeUid === d?.me));
  const matches = (x: Proj) => inScope(x, scope) && (!type || x.category === type) && `${x.title} ${x.description} ${x.cls ?? ""} ${x.tasks.map((k) => k.title).join(" ")}`.toLowerCase().includes(q.trim().toLowerCase());
  const clear = () => { setQ(""); setScope("all"); setType(""); setStat("all"); };
  const go = (id: string) => { const x = d?.projects.find((p) => p.id === id); if (!x || !matches(x) || (stat !== "all" && x.status !== stat)) clear(); setOpen(id); setView("details"); setTimeout(() => detail.current?.firstElementChild?.scrollIntoView({ block: "nearest" }), 60); };
  // Alert clicked → that project. An unanswered invite is shown in NEEDS YOU; accepting then opens it.
  useOpenItem("project", (id) => { go(id); void load(); });
  const done = async (r: { error?: string; msg?: string; id?: string; ids?: string[]; warn?: boolean }, quiet: boolean) => {
    setBusy(false);
    if (r.error) setToast([r.error, false]); else if (r.warn) setToast([String(r.msg), false]); else if (quiet) setToast(null); else setToast([String(r.msg ?? "Saved"), true]);
    await load();
    return r;
  };
  /** late = a box that saves by itself when you leave it: the buttons stay on, or the click that made you leave it is lost. */
  const run = async (body: Record<string, unknown>, quiet = false, late = false) => { if (!late) setBusy(true); return done(await window.cn.hub.projectsAction(body).catch(() => ({ error: "No answer from the app" }) as { error?: string; msg?: string; id?: string; ids?: string[]; warn?: boolean }), quiet); };
  const runRoad = async (body: Record<string, unknown>) => { setBusy(true); return done(await window.cn.hub.roadmapAction(body).catch(() => ({ error: "No answer from the app" }) as { error?: string; msg?: string }), false); };
  const name = useCallback((uid: string) => d?.people.find((x) => x.uid === uid)?.name ?? "Unknown", [d]);
  const col = (uid: string) => COLS[[...uid].reduce((s, c) => s + c.charCodeAt(0), 0) % COLS.length]!;

  if (error && !d) return <main className="grid flex-1 place-items-center text-[14px] text-bad"><div className="text-center"><p>⚠ {error}</p><button type="button" onClick={() => void load()} className="mt-3 min-h-[40px] border border-cyan px-4 text-cyan">Try again</button></div></main>;
  if (!d) return <main className="grid flex-1 place-items-center text-[14px] text-dim">Loading…</main>;
  const live = d.projects.filter((p) => p.myRole !== "pending");
  const base = live.filter(matches), list = stat === "all" ? base : base.filter((p) => p.status === stat);
  const types = [...new Set([...d.categories, ...live.map((p) => p.category)])]; // + "Mod" from before v4, while a project still has it
  // The project you opened. When a search or filter hides it: the first match, and it comes back when you clear the search.
  const cur = list.find((p) => p.id === open) ?? list.find((p) => p.id === shown.current) ?? GROUPS.map((k) => list.find((p) => p.status === k)).find(Boolean) ?? null;
  shown.current = cur?.id ?? null;
  const mineClosed = live.filter((p) => p.myRole === "owner" && closed(p));
  const inv = live.find((p) => p.id === invite && p.myRole === "owner");
  if (cur && open === null) setOpen(cur.id); // a refresh never swaps the project you are looking at
  const Av = ({ uid, s = 24 }: { uid: string; s?: number }) => <i title={name(uid)} className="pt-av grid shrink-0 place-items-center rounded-full font-bold not-italic text-black" style={{ width: s, height: s, fontSize: s * 0.4, background: col(uid) }}>{ini(name(uid))}</i>;
  const btn = "min-h-[40px] border border-white/20 px-4 text-[13px] text-white hover:border-cyan disabled:opacity-40", goB = "min-h-[40px] border border-cyan bg-cyan/10 px-4 text-[13px] text-cyan hover:bg-cyan/20 disabled:opacity-40"; // pop-up windows
  const pickScope = (s: Scope) => { setScope(s); setType(""); }, pickType = (t: string) => { setType(t === type ? "" : t); setScope("all"); setStat("all"); };
  const lock = (p: Proj) => (p.privacy === "private" ? "🔒 " : "");
  const star = (p: Proj) => <button type="button" aria-pressed={!!p.star} aria-label={`${p.star ? "Remove star from" : "Star"} ${p.title}`} disabled={busy} onClick={() => void run({ action: "star", id: p.id, on: !p.star }, true)} className={`pt-star ${p.star ? "on" : ""}`}>{p.star ? "★" : "☆"}</button>;

  return (
    <div className={`pt ${o.own ? "" : "nomenu"}`}>
      <nav className="pt-nav" aria-label="Project Tracker menu"><img src={logo} alt="505th Expeditionary Force" />
        <button type="button" onClick={() => o.onOwn(false)}>← Main menu</button>
        {d.road && <button type="button" className="t" onClick={() => o.onPage("panel-roadmap")}>ROADMAP</button>}
        <span className="t" aria-current="page">PROJECT TRACKER</span>
        {(Object.keys(SCOPES) as Scope[]).map((s) => <button key={s} type="button" aria-pressed={scope === s && !type} onClick={() => pickScope(s)} className={`s ${scope === s && !type ? "on" : ""}`}>{SCOPES[s]}<span className="n">{live.filter((p) => inScope(p, s)).length}</span></button>)}
        <h2><button type="button" aria-expanded={allTypes} title={allTypes ? "Minimise the types" : "Show all types"} onClick={() => { keep("pj:types", allTypes ? "" : "open"); setAllTypes(!allTypes); }}>TYPES<span className="n">{allTypes ? "− Hide" : "＋ Show"}</span></button></h2>
        {types.filter((t) => allTypes || t === type).map((t) => { const n = live.filter((p) => p.category === t).length; return <button key={t} type="button" aria-pressed={type === t} onClick={() => pickType(t)} className={type === t ? "on" : ""}><Ic d={icon(t)} />{t}{n > 0 && <span className="n mut">{n}</span>}</button>; })}
        {mineClosed.length > 0 && <button type="button" className="cl" onClick={() => setClean(true)}>Clean up finished<span className="n">{mineClosed.length}</span></button>}
      </nav>
      <main className="pt-main" aria-label="Project Tracker">
        <header className="pt-head"><div>
          <h1>PROJECT <span>TRACKER</span></h1><svg viewBox="0 0 48 24" width="48" height="24" aria-hidden="true"><path d="M0 24L14 0h10L10 24zM20 24L34 0h10L30 24z" fill="currentColor" /></svg>
          {d.road && <button type="button" className="pt-road" onClick={() => o.onPage("panel-roadmap")}><span>DEVELOPMENT ROADMAP →</span></button>}<span className="sp" />
          <button type="button" className="pt-b pt-mm" onClick={() => o.onOwn(false)}>← Main menu</button>{!o.own && <button type="button" className="pt-b pt-pm" onClick={() => o.onOwn(true)}>☰ Project menu</button>}
          <button type="button" onClick={() => setForm({ privacy: "invite", priority: "med", status: "planning", category: type && d.categories.includes(type) ? type : "Other" })} className="pt-b gold">＋ New project</button></div></header>
        {error && <p role="alert" className="late">⚠ {error}</p>}
        <NeedsYou d={d} hot={open} name={name} reload={load} onMsg={(m, ok) => setToast([m, ok])} onOpen={go} />
        <div className="pt-bar">
          <button type="button" aria-pressed={stat === "all"} onClick={() => setStat("all")} className={`pt-chip ${stat === "all" ? "on" : ""}`} style={{ "--k": "var(--c)", "--i": "var(--c)" } as React.CSSProperties}>All&nbsp; {base.length}</button>
          {GROUPS.map((k) => <button key={k} type="button" aria-pressed={stat === k} onClick={() => setStat(k)} className={`pt-chip ${stat === k ? "on" : ""}`} style={kv(k)}>{STAT[k][0]}&nbsp; {base.filter((p) => p.status === k).length}</button>)}
          <select className="pt-sel" aria-label="Which projects" value={scope} onChange={(e) => pickScope(e.target.value as Scope)}>{(Object.keys(SCOPES) as Scope[]).map((s) => <option key={s} value={s}>{SCOPES[s]}</option>)}</select>
          <select className="pt-sel" aria-label="Project type" value={type} onChange={(e) => { setType(e.target.value); setScope("all"); }}><option value="">All types</option>{types.map((t) => <option key={t}>{t}</option>)}</select>
          <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Find a project or task" aria-label="Find a project or task" />
          {(stat === "done" || stat === "cancel") && mineClosed.length > 0 && <button type="button" className="pt-b" onClick={() => setClean(true)}>Clean up</button>}
          <div className="pt-views" role="group" aria-label="View">{(["list", "details", "board"] as const).map((v) => <button key={v} type="button" aria-pressed={view === v} onClick={() => setView(v)} className={view === v ? "on" : ""}>{v[0]!.toUpperCase() + v.slice(1)}</button>)}</div></div>
        {!list.length && <div className="pt-g pt-no">{live.length ? <>No project here. <button type="button" className="pt-lk" onClick={clear}>Show all projects</button></> : "No projects yet. Press ＋ New project."}</div>}
        {list.length > 0 && view === "list" && <div className="pt-g pt-tw"><table className="pt-tb"><thead><tr><th scope="col">Project</th><th scope="col">Type</th><th scope="col">Status</th><th scope="col" style={{ width: "22%" }}>Progress</th><th scope="col">Due</th></tr></thead><tbody>
          {GROUPS.flatMap((k) => list.filter((p) => p.status === k)).map((p) => <tr key={p.id}><th scope="row"><button type="button" className="pt-lk pt-ov" onClick={() => go(p.id)}>{lock(p)}{p.title}</button></th><td>{p.category}</td><td><St s={p.status} /></td><td><span className="r"><Bar p={p} />{pct(p)}%</span></td><td><Due p={p} /></td></tr>)}</tbody></table></div>}
        {list.length > 0 && view === "board" && <div className="pt-bd">{GROUPS.filter((k) => stat === "all" || stat === k).map((k) => { const l = list.filter((p) => p.status === k); return <section key={k} aria-label={STAT[k][0]} style={kv(k)}><h2>{STAT[k][0]}&nbsp; {l.length}</h2>
          {l.map((p) => <button key={p.id} type="button" className="pt-cd" onClick={() => go(p.id)}>{p.cover && <img src={p.cover} alt="" loading="lazy" />}<span><b>{lock(p)}{p.title}</b><Bar p={p} /><span className="r"><span>{pct(p)}%</span><Due p={p} /></span></span></button>)}
          {!l.length && <p className="mut">None</p>}</section>; })}</div>}
        {cur && view === "details" && <div className="pt-cols">
          <nav aria-label="Projects" className="pt-g pt-ls">{GROUPS.flatMap((k) => list.filter((p) => p.status === k)).map((p) => { const on = p.id === cur.id; return <div key={p.id} className="pt-li"><button type="button" aria-current={on || undefined} onClick={() => go(p.id)} className={`o ${on ? "on" : ""}`}><Ic d={icon(p.category)} s={30} />
            <span className="in"><span className="nm pt-ov">{lock(p)}{p.title}</span><span className="r"><Bar p={p} /><span className="pc">{pct(p)}%</span><St s={p.status} /></span>{lateOf(p) > 0 && <small><Due p={p} /></small>}</span></button>{star(p)}</div>; })}</nav>
          <div ref={detail} style={{ display: "contents" }}><Detail key={cur.id} p={cur} d={d} busy={busy} run={run} runRoad={runRoad} name={name} Av={Av} drafts={drafts.current} types={types} onPage={o.onPage} onGone={() => setOpen(null)} onEdit={() => setForm(cur)} onInvite={() => setInvite(cur.id)} setToast={setToast} /></div>
        </div>}
      </main>
      {form && <ProjForm p={form} cats={[...new Set([...(form.id && form.category ? [form.category] : []), ...d.categories])]} busy={busy} btn={btn} go={goB} onClose={() => setForm(null)}
        onSave={async (v) => { const r = await run(form.id ? { action: "update", id: form.id, ...v } : { action: "create", ...v }); if (!r.error) { setForm(null); if (r.id) go(r.id); } }} setToast={setToast} />}
      {inv && <Invite key={inv.id} p={inv} d={d} busy={busy} btn={btn} go={goB} Av={Av} onClose={() => setInvite(null)}
        onSend={async (invites, message) => { const r = await run({ action: "invite", id: inv.id, invites, message }); if (!r.error) setInvite(null); }} />}
      {clean && <CleanUp l={mineClosed} road={!!d.road} busy={busy} btn={btn} onClose={() => setClean(false)} onDelete={async (ids, keepRoad) => { const r = await run({ action: "closed.delete", ids, keep: keepRoad }); if (!r.error) { (r.ids ?? []).forEach((x) => drafts.current.delete(x)); setClean(false); setOpen(null); } }} />}
      {toast && <div role="status" className={`fixed bottom-3 left-1/2 z-50 flex min-h-[44px] max-w-[90vw] -translate-x-1/2 items-center gap-3 border border-l-4 bg-panel px-5 py-3 text-[15px] font-bold ${toast[1] ? "border-ok text-ok" : "border-bad text-bad"}`}><span>{toast[1] ? "✓ " : "⚠ "}{toast[0]}</span>{!toast[1] && <button type="button" onClick={() => setToast(null)} className="pt-b">Close</button>}</div>}
    </div>
  );
}

type AvT = (p: { uid: string; s?: number }) => React.JSX.Element;

/** NEEDS YOU: invites to answer, then my tasks that are late or due in the next 3 days. Not shown when there is nothing. */
function NeedsYou(p: { d: ProjData; hot: string | null; name: (u: string) => string; reload: () => Promise<void>; onMsg: (m: string, ok: boolean) => void; onOpen: (id: string) => void }) {
  const [all, setAll] = useState(false);
  const invites = p.d.projects.filter((x) => x.myRole === "pending");
  const tasks = p.d.projects.filter((x) => x.myRole !== "pending" && !closed(x)).flatMap((x) => x.tasks.filter((k) => !k.done && k.due && k.assigneeUid === p.d.me && daysTo(k.due) <= 3).map((k) => ({ k, x, n: daysTo(k.due) }))).sort((a, b) => a.n - b.n);
  if (!invites.length && !tasks.length) return null;
  const shown = all ? tasks : tasks.slice(0, 4);
  return <section aria-label="Needs you" className="pt-ny"><h2>NEEDS YOU</h2>
    {invites.map((x) => <InviteBanner key={x.id} p={x} me={p.d.me} reload={p.reload} hot={x.id === p.hot} onMsg={p.onMsg} onAccepted={() => p.onOpen(x.id)} by={p.name(x.members.find((m) => m.uid === p.d.me)?.invitedBy ?? "")} />)}
    {tasks.length > 0 && <div className="pt-nt">{shown.map(({ k, x, n }) => <button key={x.id + k.id} type="button" title={x.title} onClick={() => p.onOpen(x.id)}><span className={n < 0 ? "late" : "gd"}>{dueText(n)}</span> · {k.title}</button>)}
      {tasks.length > shown.length && <button type="button" onClick={() => setAll(true)} className="gd">+ {tasks.length - shown.length} more</button>}</div>}
  </section>;
}

function InviteBanner({ p, me, by, reload, hot, onMsg, onAccepted }: { p: Proj; reload: () => Promise<void>; me: string; by: string; hot: boolean; onMsg: (m: string, ok: boolean) => void; onAccepted: () => void }) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => { if (hot) box.current?.scrollIntoView({ block: "center" }); }, [hot]); // opened from its alert
  const [busy, setBusy] = useState(false);
  const m = p.members.find((x) => x.uid === me);
  const [err, setErr] = useState("");
  const answer = async (accept: boolean) => { setBusy(true); setErr("");
    const r = await window.cn.hub.projectsAction({ action: "respond", id: p.id, accept, inviteAt: m?.atISO }).catch(() => ({ error: "No answer from the app" }) as { error?: string; msg?: string; warn?: boolean }); setBusy(false);
    if (r.error) { setErr(r.error); void reload(); return; }
    onMsg(String(r.msg ?? "Saved"), !r.warn);
    dispatchEvent(new Event("hub:refresh"));
    await reload();
    if (accept) onAccepted(); };
  return <div ref={box} role="alert" className={`pt-inv ${hot ? "hot" : ""}`}>
    <div><b>{by} invited you to {p.title}.</b> As {m?.role === "viewer" ? "viewer: you can read and comment." : "editor: you can add and finish tasks."}{m?.message ? ` “${m.message}”` : ""}{m?.atISO ? ` ${ago(m.atISO)} ago`.replace("now ago", "just now") : ""}
      {err && <span role="status" className="late"> ⚠ {err}</span>}</div>
    <button type="button" disabled={busy} onClick={() => void answer(true)} className="pt-b yes">Accept and open</button>
    <button type="button" disabled={busy} onClick={() => void answer(false)} className="pt-b">Decline</button></div>;
}

/** A box that saves when you leave it or press Enter (a date must not be saved while you are still typing the year). */
function LateInput(p: { value: string; type?: string; label: string; max?: number; placeholder?: string; onSave: (v: string) => void }) {
  const [v, setV] = useState(p.value);
  useEffect(() => setV(p.value), [p.value]);
  const save = () => { if (v.trim() !== p.value) p.onSave(v.trim()); };
  return <input type={p.type ?? "text"} aria-label={p.label} maxLength={p.max} placeholder={p.placeholder} value={v} onChange={(e) => setV(e.target.value)} onBlur={save} onKeyDown={(e) => { if (e.key === "Enter") save(); }} />;
}

/** ⋯ on a task: name, person, priority, date, place, delete. One Save, so one alert. */
function EditTask(p: { k: ProjTask; team: string[]; name: (u: string) => string; busy: boolean; first: boolean; last: boolean; onSave: (patch: Record<string, unknown>) => void; onMove: (by: number) => void; onDelete: () => void }) {
  const { k } = p;
  const [mine, setMine] = useState<Partial<Pick<ProjTask, "title" | "assigneeUid" | "priority" | "due">>>({}); // only what you changed: the rest can be newer
  const v = { title: k.title, assigneeUid: k.assigneeUid, priority: k.priority, due: k.due, ...mine };
  const setV = (n: typeof v) => setMine(Object.fromEntries(Object.entries(n).filter(([key, x]) => x !== k[key as keyof typeof v])));
  const patch = Object.fromEntries(Object.entries(mine).filter(([key, x]) => x !== k[key as keyof typeof v]));
  return <form className="pt-ed" onSubmit={(e) => { e.preventDefault(); if (v.title.trim() && Object.keys(patch).length) p.onSave(patch); }}>
    <label className="w">Name<input value={v.title} maxLength={200} onChange={(e) => setV({ ...v, title: e.target.value })} /></label>
    <label>Who does it<select value={v.assigneeUid} onChange={(e) => setV({ ...v, assigneeUid: e.target.value })}><option value="">Nobody yet</option>{[...new Set([...p.team, ...(k.assigneeUid ? [k.assigneeUid] : [])])].map((u) => <option key={u} value={u}>{p.name(u)}</option>)}</select></label>
    <label>Priority<select value={v.priority} onChange={(e) => setV({ ...v, priority: e.target.value as ProjTask["priority"] })}><option value="high">▲ High</option><option value="med">■ Medium</option><option value="low">▼ Low</option></select></label>
    <label>Due date<input type="date" value={v.due} onChange={(e) => setV({ ...v, due: e.target.value })} /></label>
    <button type="submit" disabled={p.busy || !v.title.trim() || !Object.keys(patch).length} className="pt-b full">Save</button>
    <button type="button" disabled={p.busy || p.first} aria-label={`Move ${k.title} up`} onClick={() => p.onMove(-1)} className="pt-b">↑ Up</button><button type="button" disabled={p.busy || p.last} aria-label={`Move ${k.title} down`} onClick={() => p.onMove(1)} className="pt-b">↓ Down</button>
    <button type="button" disabled={p.busy} aria-label={`Delete ${k.title}`} onClick={p.onDelete} className="pt-b red">Delete</button></form>;
}

function Detail(p: { p: Proj; d: ProjData; busy: boolean; run: Run; runRoad: Run; name: (u: string) => string; Av: AvT; drafts: Map<string, Draft>; types: string[];
  onPage: (id: string) => void; onGone: () => void; onEdit: () => void; onInvite: () => void; setToast: (t: [string, boolean]) => void }) {
  const x = p.p, t = today(), role = x.myRole, { busy, run, name } = p;
  const owner = role === "owner", edit = owner || role === "editor";
  const [tab, setTab] = useState<"tasks" | "pics" | "talk" | "links" | "log">("tasks");
  const [tf, setTf] = useState("all");
  const [ed, setEd] = useState(""); // the task whose ⋯ is open
  const [add, setAdd] = useState(""); // the task that gets a sub-task
  const [dr, setDrRaw] = useState<Draft>(p.drafts.get(x.id) ?? EMPTY);
  const setDr = (f: Partial<Draft> | ((o: Draft) => Draft)) => setDrRaw((o) => { const n = typeof f === "function" ? f(o) : { ...o, ...f }; p.drafts.set(x.id, n); return n; });
  const [up, setUp] = useState(false);
  const file = useRef<HTMLInputElement>(null);
  const team = [x.ownerUid, ...x.members.filter((m) => m.status === "active").map((m) => m.uid)];
  const top = x.tasks.filter((k) => !k.parent), links = x.links ?? [], notes = x.notes ?? "";
  const show = (k: ProjTask) => tf === "all" || (tf === "mine" ? k.assigneeUid === p.d.me : tf === "open" ? !k.done : k.done);
  const n = x.deadline && !closed(x) ? daysTo(x.deadline) : null;
  const update = (v: Record<string, unknown>) => void run({ action: "update", id: x.id, ...v }, true);
  const upload = async (files: File[]) => {
    if (!files.length) return;
    setUp(true);
    const urls: string[] = [];
    for (const f of files.slice(0, 10)) {
      if (!f.type.startsWith("image/") || f.size > 10e6) { p.setToast([`${f.name}: images up to 10 MB only`, false]); continue; }
      const r = await window.cn.hub.upload("505th_projects", f.name, f.type, new Uint8Array(await f.arrayBuffer())).catch(() => ({ error: "Upload failed" }) as { url?: string; error?: string });
      if (r.url) urls.push(r.url); else p.setToast([r.error ?? "Upload failed", false]);
    }
    setUp(false);
    if (urls.length) await run({ action: "image.add", id: x.id, urls });
  };
  const move = (k: ProjTask, by: number) => {
    const same = x.tasks.filter((c) => c.parent === k.parent), i = same.indexOf(k), other = same[i + by];
    if (!other) return;
    const order = x.tasks.map((c) => (c.id === k.id ? other.id : c.id === other.id ? k.id : c.id));
    void run({ action: "task.reorder", id: x.id, order }, true);
  };
  const row = (k: ProjTask, sub = false): React.JSX.Element => {
    const kids = x.tasks.filter((c) => c.parent === k.id), nd = kids.filter((c) => c.done).length, late = !k.done && !closed(x) && !!k.due && k.due < t, same = x.tasks.filter((c) => c.parent === k.parent);
    const st: Stat | "todo" = k.done ? "active" : nd ? "planning" : "todo", vis = kids.filter(show), adding = add === k.id;
    const info = [k.priority === "high" && !k.done ? "▲ High" : "", k.assigneeUid ? name(k.assigneeUid) : sub ? "" : "Nobody yet", k.due ? (late ? `⚠ ${dueText(daysTo(k.due))}` : `due ${day(k.due)}`) : "", kids.length ? `${nd} of ${kids.length} sub-tasks` : ""].filter(Boolean).join(" · ");
    return <div key={k.id} className={`${sub ? "pt-kid" : "pt-tk"} ${ed === k.id || adding ? "use" : ""} ${late ? "od" : ""}`}><div className="pt-tr">
      <button type="button" role="checkbox" aria-checked={k.done} disabled={!edit || busy} onClick={() => void run({ action: "task.update", id: x.id, taskId: k.id, patch: { done: !k.done } }, true)} className={`pt-ck ${k.done ? "y" : ""}`}><i aria-hidden="true">{k.done ? "✓" : ""}</i><span><span className="x">{k.title}</span>{info && <small className={late ? "late" : ""}>{info}</small>}</span></button>
      {!sub && <span className="pt-st" style={st === "todo" ? ({ "--k": "#7d8a99", "--i": "#b9c4d0" } as React.CSSProperties) : kv(st)}>{k.done ? "Done" : nd ? "In progress" : "To do"}</span>}
      {!sub && edit && <button type="button" className="pt-b go" aria-label={`Add a sub-task to ${k.title}`} onClick={() => { setAdd(adding ? "" : k.id); setDr({ sub: "" }); }}>＋ Sub-task</button>}
      {edit && <button type="button" className="pt-b sq" aria-expanded={ed === k.id} aria-label={`Change ${k.title}`} onClick={() => setEd(ed === k.id ? "" : k.id)}>⋯</button>}</div>
      {ed === k.id && edit && <EditTask key={JSON.stringify([k.title, k.assigneeUid, k.priority, k.due])} k={k} team={team} name={name} busy={busy} first={same[0] === k} last={same.at(-1) === k} onMove={(by) => move(k, by)}
        onSave={async (patch) => { const r = await run({ action: "task.update", id: x.id, taskId: k.id, patch }, true); if (!r.error) setEd(""); }}
        onDelete={async () => { if (await askBox(`DELETE TASK?\n\n${k.title}${kids.length ? `\n\nIts ${kids.length} sub-task(s) are deleted too.` : ""}`)) void run({ action: "task.delete", id: x.id, taskId: k.id }, true); }} />}
      {(vis.length > 0 || (adding && edit)) && <div className="pt-kids">{vis.map((c) => row(c, true))}
        {adding && edit && <form className="pt-add" onSubmit={async (e) => { e.preventDefault(); const sent = dr.sub; if (!sent.trim() || busy) return; const r = await run({ action: "task.add", id: x.id, title: sent, parent: k.id }, true); if (!r.error) setDr((s) => (s.sub === sent ? { ...s, sub: "" } : s)); }}>
          <input autoFocus value={dr.sub} maxLength={200} onChange={(e) => setDr({ sub: e.target.value })} placeholder="Write a sub-task" aria-label={`New sub-task for ${k.title}`} /><button type="submit" disabled={busy || !dr.sub.trim()} className="pt-b full">Add</button><button type="button" onClick={() => setAdd("")} className="pt-b">Close</button></form>}</div>}
    </div>;
  };
  const tabs: [typeof tab, string][] = [["tasks", "Tasks"], ["pics", `Pictures ${x.images.length || ""}`], ["talk", `Discussion ${x.comments.length || ""}`], ["links", `Links ${links.length || ""}`], ["log", "Activity"]];
  const visible = top.filter((k) => show(k) || x.tasks.some((c) => c.parent === k.id && show(c)));
  return <><article aria-label={x.title} className="pt-g pt-dt">
    {x.cover && <img src={x.cover} alt="" className="pt-cv" />}
    <div className="pt-top"><button type="button" onClick={(e) => { const l = e.currentTarget.closest(".pt-cols")?.querySelector(".pt-ls"); l?.scrollIntoView(); l?.querySelector<HTMLElement>(".o.on")?.focus({ preventScroll: true }); }} className="pt-b pt-back">↑ All projects</button><div className="pt-row"><h2 className="pt-ov">{x.title}</h2>
        {owner ? <select aria-label="Status" value={x.status} disabled={busy} onChange={(e) => update({ status: e.target.value })} style={{ borderColor: STAT[x.status][1], color: STAT[x.status][2] }}>{GROUPS.map((k) => <option key={k} value={k}>{STAT[k][0]}</option>)}</select> : <St s={x.status} />}</div>
      {n !== null && <span className={n < 0 ? "late" : "gd"}>{n < 0 ? `⚠ Deadline was ${day(x.deadline)}, ${-n} day${n === -1 ? "" : "s"} late` : `Due ${day(x.deadline)} (${n === 0 ? "today" : `${n} day${n === 1 ? "" : "s"}`})`}</span>}
      <p className="pt-desc pt-ov">{x.description || <span className="mut">No description yet.</span>}</p>
      <div className="pt-row">{owner ? <><button type="button" onClick={p.onEdit} className="pt-b">Edit</button><button type="button" onClick={() => file.current?.click()} className="pt-b">Change cover</button>
          <button type="button" onClick={async () => { if (await askBox(`DELETE PROJECT?\n\n${x.title}\n\nAll tasks, images, notes and comments are removed.`)) { const r = await run({ action: "delete", id: x.id }); if (!r.error) { p.drafts.delete(x.id); p.onGone(); } } }} className="pt-b red">Delete</button></>
        : <button type="button" onClick={async () => { if (await askBox(`LEAVE PROJECT?\n\n${x.title}\n\nYour tasks go to nobody.`)) { const r = await run({ action: "leave", id: x.id }); if (!r.error) p.onGone(); } }} className="pt-b">Leave project</button>}</div>
      <input ref={file} type="file" accept="image/*" hidden onChange={async (e) => { const f = e.target.files?.[0]; e.target.value = ""; if (!f) return;
        const r = await window.cn.hub.upload("505th_projects", f.name, f.type, new Uint8Array(await f.arrayBuffer())).catch(() => ({ error: "Upload failed" }) as { url?: string; error?: string }); if (r.url) void run({ action: "update", id: x.id, cover: r.url }); else p.setToast([r.error ?? "Upload failed", false]); }} />
      <div className="pt-tabs" role="group" aria-label="Parts of the project">{tabs.map(([k, l]) => <button key={k} type="button" aria-pressed={tab === k} onClick={() => setTab(k)} className={tab === k ? "on" : ""}><Ic d={UI[k]} s={18} />{l}</button>)}</div></div>
    {tab === "tasks" && <div className="pt-tab">
      <div className="pt-row"><b>{top.filter((k) => k.done).length} of {top.length} tasks done</b><Bar p={x} /><b>{pct(x)}%</b><select aria-label="Show tasks" value={tf} onChange={(e) => setTf(e.target.value)}><option value="all">All tasks</option><option value="mine">Mine</option><option value="open">Open</option><option value="done">Done</option></select></div>
      {visible.map((k) => row(k))}
      {!visible.length && <p className="pt-no">{top.length ? "No task here. Choose All tasks." : "No tasks yet"}</p>}
      {edit && <form className="pt-add" onSubmit={async (e) => { e.preventDefault(); const sent = dr.title; if (!sent.trim() || busy) return; const r = await run({ action: "task.add", id: x.id, title: sent }, true); if (!r.error) setDr((s) => (s.title === sent ? { ...s, title: "" } : s)); }}>
        <input value={dr.title} onChange={(e) => setDr({ title: e.target.value })} maxLength={200} placeholder="Add a task" aria-label="New task" /><button type="submit" disabled={busy || !dr.title.trim()} className="pt-b go">＋ Add task</button></form>}</div>}
    {tab === "pics" && <div className="pt-tab"><div className="pt-gal" onDragOver={(e) => edit && e.preventDefault()} onDrop={(e) => { if (!edit) return; e.preventDefault(); void upload([...e.dataTransfer.files]); }}>
        {x.images.map((im) => <figure key={im.url}><a href={im.url} target="_blank" rel="noreferrer"><img src={im.url} alt={im.name || "Project picture"} loading="lazy" /></a>
          {edit && <figcaption>{owner && x.cover !== im.url ? <button type="button" className="pt-lk" onClick={() => void run({ action: "update", id: x.id, cover: im.url })}>Make cover</button> : <span>{x.cover === im.url ? "Cover" : ""}</span>}
            <button type="button" className="pt-lk late" onClick={async () => { if (await askBox("REMOVE PICTURE?\n\nIt is removed from this project.")) void run({ action: "image.remove", id: x.id, url: im.url }, true); }}>Remove</button></figcaption>}</figure>)}
        {edit && <label className="pt-up">{up ? "Uploading…" : "＋ Upload or drop"}<input type="file" accept="image/*" multiple disabled={up} className="pt-sr" onChange={(e) => { void upload([...(e.target.files ?? [])]); e.target.value = ""; }} /></label>}</div>
      {!edit && !x.images.length && <p className="pt-no">No pictures yet</p>}</div>}
    {tab === "talk" && <div className="pt-tab">{x.comments.map((c) => <div key={c.id} className="pt-cm"><p.Av uid={c.uid} s={30} /><div><div className="h"><b>{name(c.uid)}</b><small>{`${ago(c.atISO)} ago`.replace("now ago", "just now")}</small>
          {(owner || c.uid === p.d.me) && <button type="button" className="pt-lk late" onClick={() => void run({ action: "comment.delete", id: x.id, commentId: c.id }, true)}>Delete</button>}</div><div className="tx">{c.text}</div></div></div>)}
      <textarea value={dr.cm} onChange={(e) => setDr({ cm: e.target.value })} rows={3} maxLength={2000} placeholder="Write a comment. Only the team sees it." aria-label="Comment" />
      <div className="pt-row"><select value="" aria-label="Tag someone, they get an alert" onChange={(e) => { const u = e.target.value; if (!u) return; setDr((s) => ({ ...s, tags: [...new Set([...s.tags, u])], cm: `${s.cm}${s.cm && !s.cm.endsWith(" ") ? " " : ""}@${name(u)} ` })); }}><option value="">@ Tag someone</option>{team.filter((u) => u !== p.d.me).map((u) => <option key={u} value={u}>{name(u)}</option>)}</select>
        <button type="button" disabled={busy || !dr.cm.trim()} onClick={async () => { const sent = dr.cm; const r = await run({ action: "comment", id: x.id, text: sent, mentions: dr.tags.filter((u) => sent.includes("@" + name(u))) }, true); if (!r.error) setDr((s) => (s.cm === sent ? { ...s, cm: "", tags: [] } : s)); }} className="pt-b full">Post</button></div></div>}
    {tab === "links" && <div className="pt-tab">{links.map((l) => <div key={l.id} className="pt-ln"><a href={l.url} target="_blank" rel="noreferrer">{l.name || l.url}{l.name && <small>{l.url}</small>}</a>{edit && <button type="button" aria-label={`Remove ${l.name || l.url}`} onClick={async () => { if (await askBox(`REMOVE LINK?\n\n${l.name || l.url}`)) void run({ action: "link.remove", id: x.id, linkId: l.id }, true); }} className="pt-b sq">✕</button>}</div>)}
      {!links.length && <p className="pt-no">No links yet. Add GitHub, Google Docs or YouTube links here.</p>}
      {edit && <form className="pt-add" onSubmit={async (e) => { e.preventDefault(); const sent = dr.url; if (!sent.trim() || busy) return; const r = await run({ action: "link.add", id: x.id, url: sent, name: dr.urlName }, true); if (!r.error) setDr((s) => (s.url === sent ? { ...s, url: "", urlName: "" } : s)); }}>
        <input value={dr.url} onChange={(e) => setDr({ url: e.target.value })} maxLength={500} placeholder="Paste a link" aria-label="Link" /><input value={dr.urlName} onChange={(e) => setDr({ urlName: e.target.value })} maxLength={80} placeholder="Name (optional)" aria-label="Name of the link" /><button type="submit" disabled={busy || !dr.url.trim()} className="pt-b go">Add link</button></form>}</div>}
    {tab === "log" && <div className="pt-tab" style={{ gap: 0 }}><span className="mut">Started {day(x.createdAtISO.slice(0, 10))}</span>{[...x.activity].reverse().map((a, i) => <div key={i} className="pt-lg"><i aria-hidden="true">{a.icon}</i><span>{a.text}</span><small>{ago(a.atISO)}</small></div>)}</div>}
  </article>
  <div className="pt-sd">
    <section className="pt-g" aria-label="Project information"><h3><Ic d={UI.info} />Project information</h3>
      <div className="pt-f"><span>Owner</span><span className="pt-ov">{name(x.ownerUid)}</span></div>
      {owner ? <>
        <label className="pt-f"><span>Type</span><select value={x.category} disabled={busy} onChange={(e) => update({ category: e.target.value })}>{p.types.filter((c) => c === x.category || p.d.categories.includes(c)).map((c) => <option key={c}>{c}</option>)}</select></label>
        <label className="pt-f"><span>Priority</span><select value={x.priority} disabled={busy} onChange={(e) => update({ priority: e.target.value })} style={x.priority === "high" ? { borderColor: "var(--bad)" } : undefined}><option value="high">▲ High</option><option value="med">■ Medium</option><option value="low">▼ Low</option></select></label>
        <div className="pt-f"><span>Due date</span><LateInput type="date" label="Due date" value={x.deadline} onSave={(v) => void run({ action: "update", id: x.id, deadline: v }, true, true)} /></div>
        <label className="pt-f"><span>Who sees it</span><select value={x.privacy} disabled={busy} onChange={async (e) => { const v = e.target.value; if (v === "private" && x.members.length && !(await askBox("MAKE IT PRIVATE?\n\nThe team keep their place, but they can't see the project while it is private.", { go: "MAKE PRIVATE", tone: "warn" }))) return; update({ privacy: v }); }}><option value="invite">People you invite</option><option value="private">Only you</option></select></label>
        {(MODS.includes(x.category) || !!x.cls) && <div className="pt-f"><span>Class name</span><LateInput label="Class name" max={60} placeholder="Optional" value={x.cls ?? ""} onSave={(v) => void run({ action: "update", id: x.id, cls: v }, true, true)} /></div>}</>
      : <><div className="pt-f"><span>Type</span><span>{x.category}</span></div><div className="pt-f"><span>Priority</span><span>{{ high: "▲ High", med: "■ Medium", low: "▼ Low" }[x.priority]}</span></div><div className="pt-f"><span>Due date</span><span>{x.deadline ? day(x.deadline) : "No date"}</span></div>{x.cls && <div className="pt-f"><span>Class name</span><span className="pt-ov">{x.cls}</span></div>}</>}
    </section>
    {p.d.road && <RoadBox x={x} busy={busy} edit={edit} run={p.runRoad} onPage={p.onPage} />}
    <section className="pt-g" aria-label="Notes"><h3><Ic d={UI.notes} />Notes</h3>
      {edit ? <><textarea rows={4} maxLength={5000} aria-label="Project notes" placeholder="Write notes for the team" value={dr.notes ?? notes} onChange={(e) => { const v = e.target.value; setDr((s) => ({ ...s, was: s.notes === null ? notes : s.was, notes: v })); }} />
        {dr.notes !== null && dr.notes !== notes && <div className="pt-row"><button type="button" disabled={busy} className="pt-b full" onClick={async () => { const sent = dr.notes; const r = await run({ action: "notes", id: x.id, notes: sent, was: dr.was }, true); if (!r.error) setDr((s) => (s.notes === sent ? { ...s, notes: null } : { ...s, was: sent ?? "" })); }}>Save notes</button><button type="button" className="pt-b" onClick={() => setDr({ notes: null })}>Undo</button><span className="gd">Not saved yet</span></div>}</>
        : <p className="pt-desc pt-ov">{notes || <span className="mut">No notes yet</span>}</p>}</section>
    <section className="pt-g" aria-label="People"><div className="pt-row"><h3 style={{ flex: 1 }}><Ic d={UI.team} />People</h3>{owner && <button type="button" onClick={p.onInvite} className="pt-b go">＋ Invite</button>}</div>
      {[{ uid: x.ownerUid, role: "owner" as const, status: "active" }, ...x.members].map((m) => { const r = m.status === "pending" ? "pending" : m.role, mine = x.tasks.filter((k) => k.assigneeUid === m.uid);
        return <div key={m.uid} className="pt-pp"><p.Av uid={m.uid} s={34} />
          <div>{name(m.uid)}<small>{m.status === "pending" ? (owner ? inviteText(m as Proj["members"][number]) : "Invited, no answer yet") : r === "viewer" ? `${joined(m)}Reads and comments` : `${joined(m)}${mine.length} task${mine.length === 1 ? "" : "s"}, ${mine.filter((k) => k.done).length} done`}</small></div>
          {owner && m.status === "pending" ? <InviteState m={m as Proj["members"][number]} name={name(m.uid)} priv={x.privacy === "private"} busy={busy} onRemind={() => void run({ action: "invite.remind", id: x.id, uid: m.uid, inviteAt: (m as Proj["members"][number]).atISO })}
              onCancel={async () => { if (await askBox(`CANCEL THE INVITE?\n\n${name(m.uid)} can no longer join ${x.title} with this invite.`, { cancel: "KEEP IT" })) void run({ action: "invite.cancel", id: x.id, uid: m.uid, inviteAt: (m as Proj["members"][number]).atISO }); }} />
            : owner && m.uid !== x.ownerUid ? <select value={m.role} disabled={busy} aria-label={`Role for ${name(m.uid)}`} onChange={async (e) => {
              const v = e.target.value; if (v === "remove") { if (await askBox(`REMOVE ${name(m.uid).toUpperCase()}?\n\nThey lose access to ${x.title}. Their tasks go to nobody.`)) void run({ action: "member", id: x.id, uid: m.uid, remove: true }); }
              else if (v === "owner") { if (await askBox(`HAND OVER OWNERSHIP?\n\n${name(m.uid)} becomes the owner of ${x.title}. You become an editor.`)) void run({ action: "transfer", id: x.id, uid: m.uid }); }
              else void run({ action: "member", id: x.id, uid: m.uid, role: v }); }}><option value="editor">Editor</option><option value="viewer">Viewer</option><option value="owner">Make owner</option><option value="remove">Remove</option></select>
            : <span style={{ color: ROLE[r][1] }}>{r[0]!.toUpperCase() + r.slice(1)}</span>}</div>; })}</section>
  </div></>;
}

/** The project's point on the roadmap. Switch on = a new linked point (Staff only). Switch off = that point is deleted. */
function RoadBox({ x, busy, edit, run, onPage }: { x: Proj; busy: boolean; edit: boolean; run: Run; onPage: (id: string) => void }) {
  const road = x.road, may = road ? road.canDelete !== false && !!road.version : x.privacy !== "private";
  const flip = async () => {
    if (!road) return void run({ action: "create", mustLink: true, title: x.title, from: { title: x.title, stage: TO_STAGE[x.status], when: x.deadline ? new Date(`${x.deadline}T12:00:00`).toLocaleDateString("en-GB", { month: "short", year: "numeric" }) : "", list: "staff", bullets: [], images: [], proj: x.id } });
    if (await askBox(`DELETE FROM THE ROADMAP?\n\n"${road.title}" and its pictures go from the roadmap. This project stays. Posts already in Discord stay.`)) void run({ action: "delete", id: road.id, version: road.version });
  };
  return <section className="pt-rd" aria-label="Roadmap"><div className="pt-row"><h3><Ic d={UI.map} />Roadmap</h3>{edit && <button type="button" role="switch" aria-checked={!!road} aria-label="Show this project on the roadmap" disabled={busy || !may} onClick={() => void flip()} className="pt-sw"><i /></button>}</div>
    {road ? <><div className="bx"><div><b>{road.title}</b><span>{STAGE[road.stage ?? ""] ?? ""}</span></div><Bar p={x} /><div><span>{pct(x)}% done{road.when ? `, ${road.when}` : ""}</span></div></div>
        <span>List: {ROAD[road.list] ?? road.list}. {x.privacy === "private" ? "This project is private, so the roadmap shows no progress." : "Progress updates by itself. Tasks, notes and people stay private."}</span>{edit && !may && <span>Only the person who added it, Commander or Developer can take it off.</span>}
        <button type="button" className="pt-lk" onClick={() => openPoint(road.id, onPage)}>Open this point on the roadmap →</button></>
      : <span>{x.privacy === "private" ? "A private project can't be on the roadmap. Change “Who sees it” first." : edit ? "Not on the roadmap. Switch it on to add this project. It starts on Staff only." : "Not on the roadmap."}</span>}</section>;
}

/** "Joined 2 h ago · " for the first week. */
const joined = (m: object) => { const at = (m as { joinedISO?: string }).joinedISO; return at && Date.now() - Date.parse(at) < 7 * 864e5 ? `Joined ${ago(at)} ago · `.replace("now ago", "just now") : ""; };
const inviteText = (m: Proj["members"][number]) => (m.seenISO ? `Seen ${ago(m.seenISO)} ago, no answer yet` : `Sent ${ago(m.atISO)} ago, not seen yet`).replace("now ago", "just now");
/** Owner's view of an unanswered invite: Sent → Seen → Joined, remind (once an hour, the server checks too), cancel. */
function InviteState(p: { m: Proj["members"][number]; name: string; priv: boolean; busy: boolean; onRemind: () => void; onCancel: () => void }) {
  const [, tick] = useState(0);
  useEffect(() => { const t = setInterval(() => tick((n) => n + 1), 30_000); return () => clearInterval(t); }, []);
  const last = Math.max(Date.parse(p.m.atISO) || 0, Date.parse(p.m.remindedISO ?? "") || 0);
  const wait = Math.max(0, Math.ceil((last + 3_600_000 - Date.now()) / 60_000));
  const steps: [string, boolean][] = [["Sent", true], ["Seen", !!p.m.seenISO], ["Joined", false]];
  return <div className="pt-iv">
    <div className="st" role="img" aria-label={`${p.name}: ${p.m.seenISO ? "seen, not joined yet" : "sent, not seen yet"}`}>{steps.map(([l, on]) => <span key={l} className={on ? "on" : ""}><i />{l}</span>)}</div>
    <div><button type="button" disabled={p.busy || p.priv || wait > 0} onClick={p.onRemind} className="pt-b go">{p.priv ? "Project is private" : wait ? `Remind in ${wait} min` : "Remind"}</button>
      <button type="button" disabled={p.busy} onClick={p.onCancel} className="pt-b">Cancel invite</button></div></div>;
}

function Shell(p: { title: string; onClose: () => void; children: React.ReactNode; foot: React.ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  // The keyboard stays in the window, and goes back to the button that opened it.
  useEffect(() => { const was = document.activeElement as HTMLElement | null; if (!box.current?.contains(was)) box.current?.querySelector<HTMLElement>("input:not([type=file]),textarea")?.focus(); return () => { if (was?.isConnected && was.getClientRects().length) was.focus(); }; }, []);
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (!box.current?.getClientRects().length) return; // another page is open, this window is hidden with its page
      if (document.querySelector('[role="alertdialog"]')) return; // a question is open on top
      if (e.key === "Escape") return p.onClose();
      if (e.key !== "Tab" || !box.current) return;
      const l = [...box.current.querySelectorAll<HTMLElement>("button:not(:disabled),input,select,textarea")].filter((x) => x.offsetParent), i = l.indexOf(document.activeElement as HTMLElement);
      if (i < 0 || (e.shiftKey ? i === 0 : i === l.length - 1)) { e.preventDefault(); l[e.shiftKey ? l.length - 1 : 0]?.focus(); }
    };
    addEventListener("keydown", k); return () => removeEventListener("keydown", k);
  });
  return <div className="fixed inset-0 z-40 grid place-items-center bg-black/60 backdrop-blur-[2px]" onMouseDown={(e) => e.target === e.currentTarget && p.onClose()}>
    <div ref={box} role="dialog" aria-modal="true" aria-label={p.title} className="cfm-pop max-h-[90vh] w-[560px] max-w-[94vw] overflow-auto border border-cyan bg-panel shadow-[0_18px_50px_rgba(0,0,0,.7),0_0_30px_rgba(0,217,255,.2)]">
      <div className="flex items-center border-b border-cyan/10 px-4 py-3"><b className="font-head text-[17px] tracking-[2.5px] text-white">{p.title}</b><button type="button" aria-label="Close" onClick={p.onClose} className="ml-auto text-dim hover:text-white">✕</button></div>
      <div className="px-4 py-3">{p.children}</div>
      <div className="flex justify-end gap-2 border-t border-cyan/10 bg-[#080b10] px-4 py-3">{p.foot}</div></div></div>;
}

const kb = (n: number) => (n < 1024 ? `${n} B` : `${(n / 1024).toFixed(1)} KB`);
/** Clean up: delete your own finished and cancelled projects, and see what that does for the database. */
function CleanUp(p: { l: Proj[]; road: boolean; busy: boolean; btn: string; onClose: () => void; onDelete: (ids: string[], keepRoad: boolean) => Promise<void> }) {
  const [info, setInfo] = useState<{ sizes?: Record<string, number>; storage?: { usedMb: number; capMb: number } | null; error?: string } | null>(null);
  const [tick, setTick] = useState<Set<string>>(new Set());
  const [road, setRoad] = useState(true);
  useEffect(() => { let on = true; void window.cn.hub.projectsAction({ action: "closed" }).catch(() => ({ error: "No answer from the app" })).then((r) => { if (on) setInfo(r); }); return () => { on = false; }; }, []);
  const l = [...p.l].sort((a, b) => (a.deadline || "9").localeCompare(b.deadline || "9") || a.title.localeCompare(b.title)), pick = l.filter((x) => tick.has(x.id)), all = pick.length === l.length, n = pick.length;
  const sum = (a: Proj[]) => a.reduce((s, x) => s + (info?.sizes?.[x.id] ?? 0), 0), st = info?.storage, onRoad = pick.filter((x) => x.road).length;
  const del = async () => { if (await askBox(`DELETE ${n} PROJECT${n === 1 ? "" : "S"}?\n\n${n === 1 ? `${pick[0]!.title}\n\n` : ""}All tasks, images, notes and comments are removed.${onRoad ? (road ? ` The Roadmap keeps ${onRoad} of them.` : ` ${onRoad} Roadmap point${onRoad === 1 ? " is" : "s are"} deleted too.`) : ""}`)) await p.onDelete(pick.map((x) => x.id), road); };
  return <Shell title="CLEAN UP FINISHED PROJECTS" onClose={p.onClose} foot={<><button type="button" onClick={p.onClose} className={p.btn}>CANCEL</button><button type="button" disabled={p.busy || !n || !info?.sizes} onClick={() => void del()} className="min-h-[40px] border border-bad bg-bad/10 px-4 text-[13px] text-bad hover:bg-bad/20 disabled:opacity-40">{n ? `DELETE ${n} PROJECT${n === 1 ? "" : "S"}` : "DELETE"}</button></>}>
    <div className="pt-cu">
      {info?.error ? <p role="alert" className="text-bad">⚠ {info.error}. You can't delete now. Close this window and try again.</p> : <p>{!info ? "Reading the sizes…" : <>{st && <>Database: <b>{st.usedMb.toFixed(1)} MB of {st.capMb} MB</b> used ({((st.usedMb / st.capMb) * 100).toFixed(1)} %). </>}These {l.length} projects use <b>{kb(sum(l))}</b>.</>}</p>}
      <label className="al"><input type="checkbox" checked={all} ref={(e) => { if (e) e.indeterminate = n > 0 && !all; }} onChange={() => setTick(all ? new Set() : new Set(l.map((x) => x.id)))} /><b>Select all</b><small>{n ? `${n} selected${info?.sizes ? `, ${kb(sum(pick))}` : ""}` : "Nothing selected"}</small></label>
      <div className="ls">{l.map((x) => <label key={x.id}><input type="checkbox" checked={tick.has(x.id)} onChange={() => { const s = new Set(tick); if (!s.delete(x.id)) s.add(x.id); setTick(s); }} /><span className="pt-ov">{x.title}<small>{STAT[x.status][0]} · {x.category}{x.deadline ? ` · ${day(x.deadline)}` : ""}{x.road ? " · On the Roadmap" : ""}</small></span><small>{info?.sizes?.[x.id] ? kb(info.sizes[x.id]!) : ""}</small></label>)}</div>
      {p.road && <label className="al"><input type="checkbox" checked={road} onChange={() => setRoad(!road)} /><span><b>Keep them on the Roadmap</b><small>{road ? "The pictures stay the same. Cancelled ones stay hidden." : "Their Roadmap points are deleted too, and the pictures change."}</small></span></label>}
    </div></Shell>;
}

function ProjForm(p: { p: Partial<Proj>; cats: string[]; busy: boolean; btn: string; go: string; onClose: () => void; onSave: (v: Record<string, unknown>) => void; setToast: (t: [string, boolean]) => void }) {
  const [v, setV] = useState({ title: p.p.title ?? "", description: p.p.description ?? "", category: p.p.category ?? "Other", priority: p.p.priority ?? "med", status: p.p.status ?? "planning", deadline: p.p.deadline ?? "", privacy: p.p.privacy ?? "invite", cover: p.p.cover ?? "" });
  const [up, setUp] = useState(false);
  const fld = "w-full border border-cyan/20 bg-[#070a0f] px-2.5 py-1.5 text-[13px] text-white outline-none focus:border-cyan [color-scheme:dark]";
  const lbl = "mb-1 mt-3 block text-[13px] tracking-[.5px] text-dim";
  return <Shell title={p.p.id ? "✎ EDIT PROJECT" : "＋ NEW PROJECT"} onClose={p.onClose}
    foot={<><button type="button" onClick={p.onClose} className={p.btn}>CANCEL</button><button type="button" disabled={p.busy || up || !v.title.trim()} onClick={() => p.onSave(v)} className={p.go}>{p.p.id ? "SAVE" : "CREATE PROJECT"}</button></>}>
    <label className={`${lbl} mt-0`}>COVER IMAGE</label>
    <label className="relative grid h-[110px] cursor-pointer place-items-center overflow-hidden border border-dashed border-cyan/25 text-[13px] tracking-[.5px] text-dim hover:border-cyan" style={v.cover ? { background: `url("${v.cover}") center/cover` } : undefined}>
      <span className="bg-black/60 px-2 py-0.5">{up ? "UPLOADING…" : v.cover ? "📷 CHANGE" : "📷 ADD A COVER (OPTIONAL)"}</span>
      <input type="file" accept="image/*" hidden onChange={async (e) => { const f = e.target.files?.[0]; if (!f) return; setUp(true); const r = await window.cn.hub.upload("505th_projects", f.name, f.type, new Uint8Array(await f.arrayBuffer())); setUp(false); if (r.url) setV({ ...v, cover: r.url }); else p.setToast([r.error ?? "Upload failed", false]); }} /></label>
    <label htmlFor="pj-t" className={lbl}>NAME</label><input id="pj-t" maxLength={80} value={v.title} onChange={(e) => setV({ ...v, title: e.target.value })} className={fld} />
    <label htmlFor="pj-d" className={lbl}>DESCRIPTION</label><textarea id="pj-d" rows={5} maxLength={5000} value={v.description} onChange={(e) => setV({ ...v, description: e.target.value })} className={`${fld} resize-y`} />
    <div className="grid grid-cols-2 gap-3">
      <div><label htmlFor="pj-c" className={lbl}>TYPE</label><select id="pj-c" value={v.category} onChange={(e) => setV({ ...v, category: e.target.value })} className={fld}>{p.cats.map((c) => <option key={c}>{c}</option>)}</select></div>
      <div><label htmlFor="pj-dl" className={lbl}>DEADLINE (OPTIONAL)</label><input id="pj-dl" type="date" value={v.deadline} onChange={(e) => setV({ ...v, deadline: e.target.value })} className={fld} /></div>
      <div><label htmlFor="pj-s" className={lbl}>STATUS</label><select id="pj-s" value={v.status} onChange={(e) => setV({ ...v, status: e.target.value as Proj["status"] })} className={fld}>{Object.entries(STAT).map(([k, [l]]) => <option key={k} value={k}>{l.toUpperCase()}</option>)}</select></div>
      <div><label htmlFor="pj-p" className={lbl}>PRIORITY</label><select id="pj-p" value={v.priority} onChange={(e) => setV({ ...v, priority: e.target.value as Proj["priority"] })} className={fld}>{Object.entries(PRI).map(([k, [l]]) => <option key={k} value={k}>{l}</option>)}</select></div>
    </div>
    <span className={lbl}>WHO CAN SEE IT</span>
    <div className="grid grid-cols-2 gap-2" role="radiogroup">{([["private", "🔒 PRIVATE", "Only you"], ["invite", "👥 INVITE ONLY", "You + people you invite"]] as const).map(([k, l, s]) =>
      <button key={k} type="button" role="radio" aria-checked={v.privacy === k} onClick={() => setV({ ...v, privacy: k })} className={`border px-3 py-2 text-left ${v.privacy === k ? "border-cyan bg-cyan/10" : "border-cyan/15"}`}>
        <b className={`block text-[13px] font-normal tracking-[.5px] ${v.privacy === k ? "text-cyan" : "text-white"}`}>{l}</b><small className="text-[13px] text-dim">{s}</small></button>)}</div>
    {p.p.id && v.privacy === "private" && (p.p.members?.length ?? 0) > 0 && <p className="mt-2 border-l-2 border-amber bg-amber/10 px-2.5 py-1.5 text-[13px] text-amber">⚠ The team keep their place but can't see the project while it's private.</p>}
  </Shell>;
}

function Invite(p: { p: Proj; d: ProjData; busy: boolean; btn: string; go: string; Av: AvT; onClose: () => void; onSend: (inv: { uid: string; role: string }[], msg: string) => void }) {
  const [q, setQ] = useState("");
  const [sel, setSel] = useState<{ uid: string; role: string }[]>([]);
  const [msg, setMsg] = useState("");
  const inTeam = new Set([p.p.ownerUid, ...p.p.members.map((m) => m.uid)]);
  const found = useMemo(() => (q.trim() ? p.d.people.filter((u) => u.name.toLowerCase().includes(q.toLowerCase())).slice(0, 8) : []), [q, p.d.people]);
  return <Shell title={`👥 INVITE TO ${p.p.title.toUpperCase()}`} onClose={p.onClose}
    foot={<><button type="button" onClick={p.onClose} className={p.btn}>CANCEL</button><button type="button" disabled={p.busy || !sel.length} onClick={() => p.onSend(sel, msg)} className={p.go}>SEND {sel.length || ""} INVITE{sel.length === 1 ? "" : "S"}</button></>}>
    <p className="mb-2 mt-0 text-[13px] text-[#aebdcc]">Choose staff to invite. They can accept or decline in the Hub or Terminal. Only staff with Projects access are listed.</p>
    <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="🔍 Find a member…" aria-label="Find a member" className="w-full border border-cyan/20 bg-[#070a0f] px-2.5 py-1.5 text-[13px] text-white outline-none focus:border-cyan" />
    {found.length > 0 && <div className="mt-0.5 border border-cyan/20 bg-[#070a0f]">{found.map((u) => { const dis = inTeam.has(u.uid) || sel.some((s) => s.uid === u.uid);
      return <button key={u.uid} type="button" disabled={dis} onClick={() => { setSel([...sel, { uid: u.uid, role: "editor" }]); setQ(""); }} className="flex w-full items-center gap-2 px-2.5 py-1.5 text-left text-[13.5px] text-white hover:bg-cyan/10 disabled:opacity-40">
        <p.Av uid={u.uid} s={22} />{u.name}<small className="ml-auto text-[13px] tracking-[.5px] text-dim">{inTeam.has(u.uid) ? "ALREADY IN TEAM" : (u.platoon || "").toUpperCase()}</small></button>; })}</div>}
    {sel.length > 0 && <><div className="mb-1 mt-3 text-[13px] tracking-[.5px] text-dim">TO INVITE</div>
      {sel.map((s) => <div key={s.uid} className="flex items-center gap-2 border-b border-white/5 py-1.5 text-[13.5px] text-white"><p.Av uid={s.uid} s={22} />{p.d.people.find((u) => u.uid === s.uid)?.name}
        <select value={s.role} onChange={(e) => setSel(sel.map((x) => (x.uid === s.uid ? { ...x, role: e.target.value } : x)))} aria-label="Role" className="ml-auto border border-cyan/20 bg-[#070a0f] px-1 text-[13px] text-white">
          <option value="editor">EDITOR — add &amp; tick tasks</option><option value="viewer">VIEWER — read + comment</option></select>
        <button type="button" aria-label="Remove" onClick={() => setSel(sel.filter((x) => x.uid !== s.uid))} className="text-dim hover:text-bad">✕</button></div>)}</>}
    <textarea value={msg} onChange={(e) => setMsg(e.target.value)} rows={2} maxLength={300} placeholder="Optional message…" aria-label="Message" className="mt-3 w-full resize-none border border-cyan/20 bg-[#070a0f] px-2.5 py-1.5 text-[13.5px] text-white outline-none focus:border-cyan" />
  </Shell>;
}
