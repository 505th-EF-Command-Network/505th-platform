import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { ProjData, Proj, ProjTask } from "../../../preload/api";
import { askBox } from "../components/Confirm";
import { openPoint, useOpenItem } from "../openItem";

/**
 * WORKSPACE → PROJECT TRACKER v3 (approved mock 2026-12-22). Same data + rules as the website (lib/projects/core.ts).
 * NEEDS YOU (invites, my late and due tasks) · List + details, or a Board by status.
 * Details: tasks (+ sub-tasks, assignee, due), team, "On the roadmap", images, discussion (@ tags), details, activity.
 * Private (owner only) or Invite only. Owner / Editor / Viewer. Alerts in the Hub + Terminal — no Discord DMs.
 */
const PRI = { high: ["▲ HIGH", "#ff4d4d"], med: ["■ MED", "#f59e0b"], low: ["▼ LOW", "#7d8a99"] } as const;
const STAT = { active: ["ACTIVE", "#22e07a"], planning: ["PLANNING", "#00d9ff"], hold: ["ON HOLD", "#f59e0b"], done: ["DONE", "#9fb0c0"] } as const;
const GROUPS = Object.keys(STAT) as Proj["status"][];
const ROLE = { owner: ["OWNER", "#c9a227"], editor: ["EDITOR", "#00d9ff"], viewer: ["VIEWER", "#7d8a99"], pending: ["PENDING", "#f59e0b"] } as const;
const ROAD: Record<string, string> = { staff: "Staff only", surprise: "Surprise. Hidden until the reveal", sup: "Supporters" };
const COLS = ["#00d9ff", "#22e07a", "#f59e0b", "#8b93f8", "#f472b6", "#2dd4bf", "#fb923c"];
const today = () => new Date().toLocaleDateString("en-CA", { timeZone: "Europe/London" });
const day = (d: string) => (d ? new Date(`${d}T12:00:00`).toLocaleDateString("en-GB", { day: "numeric", month: "short" }) : "");
const daysTo = (d: string) => Math.round((Date.parse(`${d}T12:00:00Z`) - Date.parse(`${today()}T12:00:00Z`)) / 864e5);
const ago = (iso: string) => { const m = Math.round((Date.now() - Date.parse(iso)) / 60000); return m < 1 ? "now" : m < 60 ? `${m} min` : m < 1440 ? `${Math.round(m / 60)} h` : `${Math.round(m / 1440)} d`; };
const ini = (n: string) => (n.replace(/^[A-Za-z0-9]+\.\s*/, "").replace(/["“”]/g, "").match(/\b\w/g) ?? ["?"]).slice(0, 2).join("").toUpperCase();
const pct = (p: Proj) => { const t = p.tasks.filter((x) => !x.parent); return t.length ? Math.round((t.filter((x) => x.done).length / t.length) * 100) : p.status === "done" ? 100 : 0; };
const nextOf = (p: Proj) => (p.tasks.find((x) => !x.parent && !x.done) ?? p.tasks.find((x) => !x.done))?.title ?? (p.tasks.length ? "All tasks done" : "No tasks yet");
const lateOf = (p: Proj) => (p.status === "done" ? 0 : p.tasks.filter((k) => !k.done && k.due && k.due < today()).length);
const dueOf = (p: Proj) => (p.status === "done" ? "Finished" : p.status === "hold" ? "Paused" : p.deadline ? `Due ${day(p.deadline)}` : "No date");
const dueText = (n: number) => (n < 0 ? `Overdue ${-n} day${n === -1 ? "" : "s"}` : n === 0 ? "Due today" : n === 1 ? "Due tomorrow" : `Due in ${n} days`);
type Draft = { title: string; assigneeUid: string; due: string; parent: string; cm: string; tags: string[] };
const EMPTY: Draft = { title: "", assigneeUid: "", due: "", parent: "", cm: "", tags: [] };
const fld = "min-h-[42px] border border-cyan/30 bg-[#070a0f] px-3 text-[13.5px] text-white [color-scheme:dark]";
const viewSaved = () => { try { return localStorage.getItem("pj:view") === "board" ? "board" : "list"; } catch { return "list"; } };

export function Projects(o: { onPage: (id: string) => void }) {
  const [d, setD] = useState<ProjData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [view, setViewRaw] = useState<"list" | "board">(viewSaved);
  const [filter, setFilter] = useState("all");
  const [q, setQ] = useState("");
  const [form, setForm] = useState<Partial<Proj> | null>(null);
  const [invite, setInvite] = useState<string | null>(null); // the project the invite window is for
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState<[string, boolean] | null>(null);
  const drafts = useRef(new Map<string, Draft>()); // unfinished task / comment text per project
  const detail = useRef<HTMLDivElement>(null);
  const shown = useRef<string | null>(null);
  const setView = (v: "list" | "board") => { setViewRaw(v); try { localStorage.setItem("pj:view", v); } catch { /* storage off */ } };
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
  const matches = (x: Proj) => (filter === "all" || (filter === "mine" ? x.myRole === "owner" : x.myRole !== "owner")) && `${x.title} ${x.description}`.toLowerCase().includes(q.trim().toLowerCase());
  const go = (id: string) => { const x = d?.projects.find((p) => p.id === id); if (!x || !matches(x)) { setQ(""); setFilter("all"); } setOpen(id); setView("list"); setTimeout(() => detail.current?.scrollIntoView({ block: "nearest" }), 60); };
  // Alert clicked → that project. An unanswered invite is shown in NEEDS YOU; accepting then opens it.
  useOpenItem("project", (id) => { go(id); void load(); });
  const run = async (body: Record<string, unknown>, quiet = false) => {
    setBusy(true);
    const r = await window.cn.hub.projectsAction(body).catch(() => ({ error: "No answer from the app" }) as { error?: string; msg?: string; id?: string; warn?: boolean });
    setBusy(false);
    if (r.error) setToast([r.error, false]); else if (r.warn) setToast([String(r.msg), false]); else if (quiet) setToast(null); else setToast([String(r.msg ?? "Saved"), true]);
    await load();
    return r;
  };
  const name = useCallback((uid: string) => d?.people.find((x) => x.uid === uid)?.name ?? "Unknown", [d]);
  const col = (uid: string) => COLS[[...uid].reduce((s, c) => s + c.charCodeAt(0), 0) % COLS.length]!;

  if (error && !d) return <main className="grid flex-1 place-items-center text-[14px] text-bad">⚠ {error}</main>;
  if (!d) return <main className="grid flex-1 place-items-center text-[14px] text-dim">Loading…</main>;
  const live = d.projects.filter((p) => p.myRole !== "pending");
  const list = live.filter(matches);
  const groups = GROUPS.map((k) => ({ k, items: list.filter((p) => p.status === k) }));
  // The project you opened. When a search or filter hides it: the first match, and it comes back when you clear the search.
  const cur = list.find((p) => p.id === open) ?? list.find((p) => p.id === shown.current) ?? groups.find((g) => g.items.length)?.items[0] ?? null;
  shown.current = cur?.id ?? null;
  const inv = live.find((p) => p.id === invite && p.myRole === "owner");
  if (cur && open === null) setOpen(cur.id); // a refresh never swaps the project you are looking at
  const Av = ({ uid, s = 24 }: { uid: string; s?: number }) => <i title={name(uid)} className="grid shrink-0 place-items-center rounded-full font-bold not-italic text-black" style={{ width: s, height: s, fontSize: s * 0.36, background: col(uid) }}>{ini(name(uid))}</i>;
  const btn = "min-h-[40px] border border-white/20 px-4 text-[13px] text-white hover:border-cyan disabled:opacity-40";
  const goB = "min-h-[40px] border border-cyan bg-cyan/10 px-4 text-[13px] text-cyan hover:bg-cyan/20 disabled:opacity-40";
  const bar = (p: Proj) => <span aria-hidden="true" className="block h-[8px] w-full bg-[#27343e]"><i className="block h-full" style={{ width: `${pct(p)}%`, background: STAT[p.status][1] }} /></span>;
  const late = (p: Proj) => { const n = lateOf(p); return n ? <span className="whitespace-nowrap text-bad">⚠ {n} overdue</span> : <span className={`whitespace-nowrap ${p.deadline && p.deadline < today() && p.status !== "done" && p.status !== "hold" ? "text-bad" : ""}`}>{dueOf(p)}</span>; };

  return (
    <main className="min-w-0 flex-1 overflow-auto px-6 py-5" aria-label="Project Tracker">
      <div className="mb-4 flex flex-wrap items-center gap-2.5"><h1 className="m-0 font-head text-[24px] font-bold tracking-[4px] text-cyan">PROJECT TRACKER</h1><span className="flex-1" />
        {([["list", "List + details"], ["board", "Board"]] as const).map(([k, l]) => <button key={k} type="button" aria-pressed={view === k} onClick={() => setView(k)} className={`min-h-[42px] border px-4 text-[13.5px] ${view === k ? "border-cyan bg-cyan/15 text-white" : "border-white/20 text-dim hover:text-white"}`}>{l}</button>)}
        <button type="button" onClick={() => setForm({ privacy: "invite", priority: "med", status: "planning", category: "Operations" })} className="min-h-[42px] border border-gold bg-gold/20 px-4 text-[13.5px] text-[#f0d070]">＋ New project</button></div>
      {error && <p role="alert" className="mb-3 mt-0 border-l-[3px] border-bad bg-bad/10 px-3 py-2 text-[13px] text-white">⚠ {error}</p>}
      <NeedsYou d={d} hot={open} name={name} reload={load} onMsg={(m, ok) => setToast([m, ok])} onOpen={go} />
      <div className="mb-4 flex flex-wrap items-end gap-2.5"><label className="flex min-w-[220px] flex-1 flex-col gap-1 text-[13px] text-[#aebdcc]">Find a project<input value={q} onChange={(e) => setQ(e.target.value)} className={fld} /></label>
        {([["all", "All"], ["mine", "Mine"], ["invited", "Shared with me"]] as const).map(([k, l]) => <button key={k} type="button" aria-pressed={filter === k} onClick={() => setFilter(k)} className={`min-h-[42px] border px-3.5 text-[13px] ${filter === k ? "border-cyan text-cyan" : "border-white/15 text-dim hover:text-white"}`}>{l}</button>)}</div>
      {!list.length && <p className="m-0 border border-white/10 bg-panel px-4 py-8 text-center text-[14px] text-dim">{live.length ? "No project matches. Clear the search or pick All." : "No projects yet. Press ＋ New project."}</p>}
      {view === "board" ? <div className="grid grid-cols-[repeat(auto-fit,minmax(230px,1fr))] items-start gap-3.5">{list.length > 0 && groups.map(({ k, items }) => <section key={k} aria-label={STAT[k][0]} className="flex flex-col gap-2.5 border border-cyan/20 bg-panel p-3">
          <h2 className="m-0 font-head text-[16px] font-bold tracking-[2px]" style={{ color: STAT[k][1] }}>{STAT[k][0]} · {items.length}</h2>
          {items.map((p) => <button key={p.id} type="button" onClick={() => go(p.id)} className="flex flex-col gap-2 border border-white/[.12] bg-[#0e151c] text-left hover:border-cyan">
            {p.cover && <span aria-hidden="true" className="block h-[70px] w-full" style={{ background: `url("${p.cover}") center/cover` }} />}
            <span className="flex w-full flex-col gap-2 p-3"><b className="break-words font-head text-[17px] leading-tight text-white">{p.privacy === "private" ? "🔒 " : ""}{p.title}</b><span className="break-words text-[13px] text-[#aebdcc]">{nextOf(p)}</span>{bar(p)}
              <span className="flex w-full justify-between text-[13px]"><span>{pct(p)}%</span><span className="text-[#aebdcc]">{late(p)}</span></span></span></button>)}
          {!items.length && <p className="m-0 py-3 text-center text-[13px] text-dim">None</p>}</section>)}</div>
        : <div className="flex flex-wrap items-start gap-4">
          {list.length > 0 && <nav aria-label="Projects" className="flex min-w-0 flex-[1_1_300px] flex-col gap-3.5">{groups.filter((g) => g.items.length).map(({ k, items }) => <div key={k} className="flex flex-col gap-1.5">
            <span className="text-[13px] tracking-[2px]" style={{ color: STAT[k][1] }}>{STAT[k][0]} · {items.length}</span>
            {items.map((p) => { const on = p.id === cur?.id; return <button key={p.id} type="button" aria-current={on || undefined} onClick={() => go(p.id)} className={`flex w-full flex-col gap-2 border px-3 py-2.5 text-left hover:border-cyan ${on ? "border-cyan bg-cyan/10 shadow-[inset_4px_0_0_#00d9ff]" : "border-white/[.12] bg-panel"}`}>
              <span className="flex w-full justify-between gap-2.5"><b className="min-w-0 break-words font-head text-[17px] leading-tight text-white">{p.privacy === "private" ? "🔒 " : ""}{p.title}</b><span className="text-[13px]">{pct(p)}%</span></span>{bar(p)}
              <span className="flex w-full justify-between gap-2.5 text-[13px] text-[#aebdcc]"><span className="min-w-0 truncate">{nextOf(p)}</span>{late(p)}</span></button>; })}</div>)}</nav>}
          {cur && <div ref={detail} className="min-w-0 flex-[2_1_460px]"><Detail key={cur.id} p={cur} d={d} busy={busy} run={run} name={name} Av={Av} btn={btn} go={goB} drafts={drafts.current} onPage={o.onPage} onGone={() => setOpen(null)} onEdit={() => setForm(cur)} onInvite={() => { setInvite(cur.id); }} setToast={setToast} /></div>}
        </div>}
      {form && <ProjForm p={form} cats={d.categories} busy={busy} btn={btn} go={goB} onClose={() => setForm(null)}
        onSave={async (v) => { const r = await run(form.id ? { action: "update", id: form.id, ...v } : { action: "create", ...v }); if (!r.error) { setForm(null); if (r.id) go(r.id); } }} setToast={setToast} />}
      {inv && <Invite key={inv.id} p={inv} d={d} busy={busy} btn={btn} go={goB} Av={Av} onClose={() => setInvite(null)}
        onSend={async (invites, message) => { const r = await run({ action: "invite", id: inv.id, invites, message }); if (!r.error) setInvite(null); }} />}
      {toast && <div role="status" className={`fixed bottom-3 left-1/2 z-50 flex min-h-[44px] max-w-[90vw] -translate-x-1/2 items-center gap-3 border border-l-4 bg-panel px-5 py-3 text-[14px] font-bold ${toast[1] ? "border-ok text-ok" : "border-bad text-bad"}`}><span>{toast[1] ? "✓ " : "⚠ "}{toast[0]}</span>{!toast[1] && <button type="button" onClick={() => setToast(null)} className="min-h-[34px] border border-white/25 px-3 text-[13px] font-normal text-white">Close</button>}</div>}
    </main>
  );
}

type AvT = (p: { uid: string; s?: number }) => React.JSX.Element;

/** NEEDS YOU: invites to answer, then my tasks that are late or due in the next 3 days. Not shown when there is nothing. */
function NeedsYou(p: { d: ProjData; hot: string | null; name: (u: string) => string; reload: () => Promise<void>; onMsg: (m: string, ok: boolean) => void; onOpen: (id: string) => void }) {
  const [all, setAll] = useState(false);
  const invites = p.d.projects.filter((x) => x.myRole === "pending");
  const tasks = p.d.projects.filter((x) => x.myRole !== "pending" && x.status !== "done").flatMap((x) => x.tasks.filter((k) => !k.done && k.due && k.assigneeUid === p.d.me && daysTo(k.due) <= 3).map((k) => ({ k, x, n: daysTo(k.due) }))).sort((a, b) => a.n - b.n);
  if (!invites.length && !tasks.length) return null;
  const shown = all ? tasks : tasks.slice(0, 6);
  return <section aria-label="Needs you" className="mb-4 flex flex-col gap-2.5 border border-amber/50 bg-amber/5 px-4 py-3.5"><h2 className="m-0 font-head text-[16px] font-bold tracking-[2px] text-amber">NEEDS YOU</h2>
    {invites.map((x) => <InviteBanner key={x.id} p={x} me={p.d.me} reload={p.reload} hot={x.id === p.hot} onMsg={p.onMsg} onAccepted={() => p.onOpen(x.id)} by={p.name(x.members.find((m) => m.uid === p.d.me)?.invitedBy ?? "")} />)}
    {tasks.length > 0 && <div className="flex flex-wrap gap-x-6 gap-y-1">{shown.map(({ k, x, n }) => <button key={x.id + k.id} type="button" title={x.title} onClick={() => p.onOpen(x.id)} className="min-h-[34px] text-left text-[14px] text-[#d6dde6] hover:text-white hover:underline"><b className="font-normal" style={{ color: n < 0 ? "#ff6b6b" : "#f59e0b" }}>{dueText(n)}</b> · {k.title}</button>)}
      {tasks.length > shown.length && <button type="button" onClick={() => setAll(true)} className="min-h-[34px] text-[14px] text-cyan hover:underline">+ {tasks.length - shown.length} more</button>}</div>}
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
  return <div ref={box} role="alert" className={`flex flex-wrap items-center gap-3 border bg-[#0e151c] px-3.5 py-3 ${hot ? "border-amber" : "border-cyan/35"}`}>
    <div className="min-w-0 flex-[1_1_300px]"><b className="block break-words font-head text-[17px] leading-tight text-white">{by} invited you to {p.title}</b><span className="break-words text-[13.5px] text-[#aeb9c4]">As {m?.role === "viewer" ? "viewer: you can read and comment." : "editor: you can add and finish tasks."}{m?.message ? ` “${m.message}”` : ""}{m?.atISO ? ` ${ago(m.atISO)} ago`.replace("now ago", "just now") : ""}</span>
      {err && <span role="status" className="block text-[13px] text-bad">⚠ {err}</span>}</div>
    <button type="button" disabled={busy} onClick={() => void answer(false)} className="min-h-[42px] border border-white/30 px-4 text-[13.5px] text-white disabled:opacity-45">Decline</button>
    <button type="button" disabled={busy} onClick={() => void answer(true)} className="min-h-[42px] border border-ok bg-ok px-5 text-[13.5px] font-bold text-[#04150b] disabled:opacity-45">Accept and open</button></div>;
}

function Detail(p: { p: Proj; d: ProjData; busy: boolean; run: (b: Record<string, unknown>, quiet?: boolean) => Promise<{ error?: string }>; name: (u: string) => string; Av: AvT; btn: string; go: string; drafts: Map<string, Draft>;
  onPage: (id: string) => void; onGone: () => void; onEdit: () => void; onInvite: () => void; setToast: (t: [string, boolean]) => void }) {
  const x = p.p, t = today(), role = x.myRole;
  const owner = role === "owner", edit = owner || role === "editor";
  const [tf, setTf] = useState("all");
  const [dr, setDrRaw] = useState<Draft>(p.drafts.get(x.id) ?? EMPTY);
  const setDr = (f: (o: Draft) => Draft) => setDrRaw((o) => { const n = f(o); p.drafts.set(x.id, n); return n; });
  const [up, setUp] = useState(false);
  const file = useRef<HTMLInputElement>(null);
  const team = [x.ownerUid, ...x.members.filter((m) => m.status === "active").map((m) => m.uid)];
  const top = x.tasks.filter((k) => !k.parent);
  const show = (k: ProjTask) => tf === "all" || (tf === "mine" ? k.assigneeUid === p.d.me : tf === "open" ? !k.done : k.done);
  const n = x.deadline ? daysTo(x.deadline) : null;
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
    if (urls.length) await p.run({ action: "image.add", id: x.id, urls });
  };
  const task = (k: ProjTask, sub = false): React.JSX.Element => {
    const kids = x.tasks.filter((c) => c.parent === k.id), late = !k.done && !!k.due && k.due < t;
    return <div key={k.id} className="flex flex-col gap-1.5">
      <div className={`flex min-h-[44px] flex-wrap items-center gap-x-3 gap-y-1 border px-3 py-1.5 hover:border-cyan/40 ${late ? "border-white/[.08] border-l-[3px] border-l-[#ff6b6b] bg-[#1a1317]" : "border-white/[.08] bg-[#0e151c]"} ${sub ? "ml-7" : ""}`}>
        <button type="button" role="checkbox" aria-checked={k.done} aria-label={`${k.title}: ${k.done ? "done" : "not done"}`} disabled={!edit || p.busy} onClick={() => void p.run({ action: "task.update", id: x.id, taskId: k.id, patch: { done: !k.done } }, true)}
          className="group/c -m-2 shrink-0 p-2 disabled:cursor-default"><span className={`grid h-5 w-5 place-items-center border text-[13px] group-hover/c:border-white ${k.done ? "border-ok bg-ok text-black" : "border-cyan"}`}>{k.done ? "✓" : ""}</span></button>
        <span className={`min-w-[120px] flex-1 break-words text-[14px] ${k.done ? "text-[#aebdcc]" : "text-white"}`}>{k.title}</span>
        {kids.length > 0 && <small className="text-[12.5px] text-[#aebdcc]">{kids.filter((c) => c.done).length} of {kids.length}</small>}
        {k.priority === "high" && !k.done && <small className="text-[12px] text-bad">▲ High</small>}
        {k.due && <span className="whitespace-nowrap text-[12.5px]" style={{ color: late ? "#ff6b6b" : k.done ? "#7d8a99" : "#f59e0b" }}>{late ? `⚠ ${dueText(daysTo(k.due))}` : day(k.due)}</span>}
        {edit ? <select value={k.assigneeUid} aria-label={`Who does ${k.title}`} onChange={(e) => void p.run({ action: "task.update", id: x.id, taskId: k.id, patch: { assigneeUid: e.target.value } }, true)}
            className="min-h-[34px] max-w-[150px] border border-transparent bg-[#0e151c] text-[12.5px] text-[#aeb9c4] hover:border-cyan/30"><option value="">Nobody yet</option>{team.map((u) => <option key={u} value={u}>{p.name(u)}</option>)}</select>
          : k.assigneeUid ? <span className="text-[12.5px] text-[#aebdcc]">{p.name(k.assigneeUid)}</span> : null}
        {edit && <button type="button" aria-label={`Delete ${k.title}`} onClick={async () => { if (await askBox(`DELETE TASK?\n\n${k.title}${kids.length ? `\n\nIts ${kids.length} sub-task(s) are deleted too.` : ""}`)) void p.run({ action: "task.delete", id: x.id, taskId: k.id }, true); }}
          className="min-h-[34px] px-1.5 text-[13px] text-dim hover:text-bad">✕</button>}
      </div>
      {kids.filter(show).map((c) => task(c, true))}
    </div>;
  };
  const road = x.road;
  return <article aria-label={x.title} className="border border-cyan/30 bg-panel">
    <header className="relative flex flex-col gap-2 border-b border-cyan/20 bg-[#0c1a24] px-5 py-4" style={x.cover ? { background: `linear-gradient(90deg,#0b1720f5 35%,#0b1720a0), url("${x.cover}") center/cover` } : undefined}>
      <span className="text-[13px] text-[#aeb9c4]"><b className="font-normal" style={{ color: STAT[x.status][1] }}>{STAT[x.status][0]}</b> · {x.category} · Owner {p.name(x.ownerUid)} · {x.privacy === "private" ? "🔒 Private" : "Invite only"}{x.priority === "high" ? <span className="text-bad"> · ▲ High priority</span> : null}</span>
      <h2 className="m-0 break-words font-head text-[26px] font-bold leading-tight text-white">{x.title}</h2>
      {n !== null && x.status !== "done" && <span className="text-[13.5px]" style={{ color: n < 0 ? "#ff6b6b" : "#f59e0b" }}>{n < 0 ? `Deadline was ${day(x.deadline)}, ${-n} day${n === -1 ? "" : "s"} late` : `Due ${day(x.deadline)} (${n === 0 ? "today" : `${n} day${n === 1 ? "" : "s"}`})`}</span>}
      <p className="m-0 whitespace-pre-wrap break-words text-[14.5px] text-[#d6dde6]">{x.description || <span className="text-dim">No description yet.</span>}</p>
      <div className="flex flex-wrap gap-2">{owner ? <><button type="button" onClick={p.onEdit} className={p.btn}>Edit</button><button type="button" onClick={() => file.current?.click()} className={p.btn}>Change cover</button>
          <button type="button" onClick={async () => { if (await askBox(`DELETE PROJECT?\n\n${x.title}\n\nAll tasks, images and comments are removed.`)) { const r = await p.run({ action: "delete", id: x.id }); if (!r.error) { p.drafts.delete(x.id); p.onGone(); } } }} className="min-h-[40px] border border-bad/60 px-4 text-[13px] text-bad hover:bg-bad/10">Delete</button></>
        : <button type="button" onClick={async () => { if (await askBox(`LEAVE PROJECT?\n\n${x.title}\n\nYour tasks go to nobody.`)) { const r = await p.run({ action: "leave", id: x.id }); if (!r.error) p.onGone(); } }} className="min-h-[40px] border border-amber/60 px-4 text-[13px] text-amber hover:bg-amber/10">Leave project</button>}</div>
      <input ref={file} type="file" accept="image/*" hidden onChange={async (e) => { const f = e.target.files?.[0]; e.target.value = ""; if (!f) return;
        const r = await window.cn.hub.upload("505th_projects", f.name, f.type, new Uint8Array(await f.arrayBuffer())); if (r.url) void p.run({ action: "update", id: x.id, cover: r.url }); else p.setToast([r.error ?? "Upload failed", false]); }} />
    </header>
    <div className="flex flex-col gap-5 px-5 py-4">
      <section aria-label="Tasks" className="flex flex-col gap-1.5"><div className="flex flex-wrap items-center gap-2"><h3 className="m-0 font-head text-[17px] font-bold text-cyan">Tasks <span className="font-normal text-[#aebdcc]">{top.filter((k) => k.done).length} of {top.length}{top.length < x.tasks.length ? " main tasks" : ""} done</span></h3><span className="flex-1" />
          {(["all", "mine", "open", "done"] as const).map((k) => <button key={k} type="button" aria-pressed={tf === k} onClick={() => setTf(k)} className={`min-h-[34px] border px-3 text-[12.5px] ${tf === k ? "border-cyan text-cyan" : "border-white/15 text-dim hover:text-white"}`}>{k[0]!.toUpperCase() + k.slice(1)}</button>)}</div>
        {top.filter((k) => show(k) || x.tasks.some((c) => c.parent === k.id && show(c))).map((k) => task(k))}
        {!top.length && <p className="m-0 py-3 text-center text-[14px] text-dim">No tasks yet</p>}
        {edit && <form className="flex flex-wrap gap-2" onSubmit={async (e) => { e.preventDefault(); const sent = dr.title; if (!sent.trim()) return; const r = await p.run({ action: "task.add", id: x.id, title: sent, assigneeUid: dr.assigneeUid, due: dr.due, parent: top.some((k) => k.id === dr.parent) ? dr.parent : null }, true); if (!r.error) setDr((s) => (s.title === sent ? { ...s, title: "" } : s)); }}>
          <input value={dr.title} onChange={(e) => { const v = e.target.value; setDr((s) => ({ ...s, title: v })); }} maxLength={200} placeholder="Add a task" aria-label="New task" className={`${fld} w-full`} />
          <select value={dr.assigneeUid} onChange={(e) => { const v = e.target.value; setDr((s) => ({ ...s, assigneeUid: v })); }} aria-label="Who does it" className={`${fld} min-w-[130px] flex-1`}><option value="">Nobody yet</option>{team.map((u) => <option key={u} value={u}>{p.name(u)}</option>)}</select>
          <input type="date" value={dr.due} onChange={(e) => { const v = e.target.value; setDr((s) => ({ ...s, due: v })); }} aria-label="Due date" className={fld} />
          <select value={top.some((k) => k.id === dr.parent) ? dr.parent : ""} onChange={(e) => { const v = e.target.value; setDr((s) => ({ ...s, parent: v })); }} aria-label="Part of" className={`${fld} min-w-[130px] max-w-[220px] flex-1`}><option value="">Main task</option>{top.map((k) => <option key={k.id} value={k.id}>Part of: {k.title.slice(0, 30)}</option>)}</select>
          <button type="submit" disabled={p.busy || !dr.title.trim()} className={p.go}>Add</button></form>}</section>
      <div className="flex flex-wrap items-start gap-5">
        <section aria-label="Team" className="min-w-0 flex-[1_1_270px]"><h3 className="m-0 mb-1 font-head text-[17px] font-bold text-cyan">Team</h3>
          {[{ uid: x.ownerUid, role: "owner" as const, status: "active" }, ...x.members].map((m) => { const r = m.status === "pending" ? "pending" : m.role; const mine = x.tasks.filter((k) => k.assigneeUid === m.uid);
            return <div key={m.uid} className={`flex gap-2.5 py-1.5 ${m.status === "pending" && owner ? "flex-wrap items-start" : "items-center"}`}><p.Av uid={m.uid} s={30} />
              <div className="min-w-0 flex-1 text-[14px] text-white"><span className="block break-words">{p.name(m.uid)}</span><small className="block text-[12.5px] text-[#aebdcc]">{m.status === "pending" ? (owner ? inviteText(m as Proj["members"][number]) : "Invited, no answer yet") : r === "viewer" ? `${joined(m)}Reads and comments` : `${joined(m)}${mine.length} task${mine.length === 1 ? "" : "s"}, ${mine.filter((k) => k.done).length} done`}</small></div>
              {owner && m.status === "pending" ? <InviteState m={m as Proj["members"][number]} name={p.name(m.uid)} priv={x.privacy === "private"} busy={p.busy} onRemind={() => void p.run({ action: "invite.remind", id: x.id, uid: m.uid, inviteAt: (m as Proj["members"][number]).atISO })}
                  onCancel={async () => { if (await askBox(`CANCEL THE INVITE?\n\n${p.name(m.uid)} can no longer join ${x.title} with this invite.`, { cancel: "KEEP IT" })) void p.run({ action: "invite.cancel", id: x.id, uid: m.uid, inviteAt: (m as Proj["members"][number]).atISO }); }} />
                : owner && m.uid !== x.ownerUid ? <select value={m.role} aria-label={`Role for ${p.name(m.uid)}`} onChange={async (e) => {
                  const v = e.target.value; if (v === "remove") { if (await askBox(`REMOVE ${p.name(m.uid).toUpperCase()}?\n\nThey lose access to ${x.title}. Their tasks go to nobody.`)) void p.run({ action: "member", id: x.id, uid: m.uid, remove: true }); }
                  else if (v === "owner") { if (await askBox(`HAND OVER OWNERSHIP?\n\n${p.name(m.uid)} becomes the owner of ${x.title}. You become an editor.`)) void p.run({ action: "transfer", id: x.id, uid: m.uid }); }
                  else void p.run({ action: "member", id: x.id, uid: m.uid, role: v }); }}
                  className="min-h-[34px] border bg-panel px-1.5 text-[12.5px]" style={{ color: ROLE[r][1], borderColor: `${ROLE[r][1]}66` }}><option value="editor">Editor</option><option value="viewer">Viewer</option><option value="owner">Make owner</option><option value="remove">Remove</option></select>
                : <span className="text-[13px]" style={{ color: ROLE[r][1] }}>{r[0]!.toUpperCase() + r.slice(1)}</span>}</div>; })}
          {owner && <button type="button" onClick={p.onInvite} className={`${p.go} mt-2`}>Invite people</button>}</section>
        {p.d.road && <section aria-label="On the roadmap" className="flex min-w-0 flex-[1_1_250px] flex-col gap-1.5 border border-gold/50 px-3.5 py-3 text-[14px]"><h3 className="m-0 font-head text-[17px] font-bold text-[#e9c65a]">{road ? "On the roadmap" : "Not on the roadmap"}</h3>
          {road ? <><span className="break-words">{road.title !== x.title ? `${road.title}. ` : ""}List: {ROAD[road.list] ?? road.list}{road.when ? `. Target: ${road.when}` : ""}</span><span className="text-[13px] text-[#aebdcc]">Progress updates the roadmap automatically. Tasks, comments and team stay private.</span></>
            : <span className="text-[13px] text-[#aebdcc]">To show it there, open the roadmap, add a point and pick this project in “Linked project”.</span>}
          <button type="button" onClick={() => (road ? openPoint(road.id, p.onPage) : p.onPage("panel-roadmap"))} className="min-h-[38px] text-left text-[13.5px] text-[#e9c65a] hover:underline">{road ? "Open this point on the roadmap →" : "Open the roadmap →"}</button></section>}</div>
      <section aria-label="Pictures"><h3 className="m-0 mb-2 font-head text-[17px] font-bold text-cyan">Pictures <span className="font-normal text-[#aebdcc]">{x.images.length}</span></h3>
        <div className="grid grid-cols-[repeat(auto-fill,minmax(130px,1fr))] gap-2" onDragOver={(e) => edit && e.preventDefault()} onDrop={(e) => { if (!edit) return; e.preventDefault(); void upload([...e.dataTransfer.files]); }}>
          {x.images.map((im) => <figure key={im.url} className="relative m-0 aspect-[16/10] overflow-hidden border border-cyan/20"><a href={im.url} target="_blank" rel="noreferrer"><img src={im.url} alt={im.name || "Project picture"} loading="lazy" className="h-full w-full object-cover" /></a>
            {edit && <figcaption className="absolute inset-x-0 bottom-0 flex justify-between bg-black/75 px-1.5 text-[12px]">{owner && x.cover !== im.url ? <button type="button" onClick={() => void p.run({ action: "update", id: x.id, cover: im.url })} className="min-h-[30px] text-white hover:underline">Make cover</button> : <span className="py-1.5 text-cyan">{x.cover === im.url ? "Cover" : ""}</span>}
              <button type="button" onClick={async () => { if (await askBox("REMOVE PICTURE?\n\nIt is removed from this project.")) void p.run({ action: "image.remove", id: x.id, url: im.url }, true); }} className="min-h-[30px] text-bad hover:underline">Remove</button></figcaption>}</figure>)}
          {edit && <label className="grid aspect-[16/10] cursor-pointer place-items-center border-2 border-dashed border-cyan/40 text-center text-[13px] text-cyan focus-within:outline focus-within:outline-2 focus-within:outline-amber hover:bg-cyan/5">{up ? "Uploading…" : "＋ Upload or drop"}<input type="file" accept="image/*" multiple disabled={up} className="sr-only" onChange={(e) => { void upload([...(e.target.files ?? [])]); e.target.value = ""; }} /></label>}
          {!edit && !x.images.length && <span className="text-[14px] text-dim">No pictures yet</span>}</div></section>
      <section aria-label="Discussion"><h3 className="m-0 mb-2 font-head text-[17px] font-bold text-cyan">Discussion <span className="font-normal text-[#aebdcc]">team only</span></h3>
        {x.comments.map((c) => <div key={c.id} className="mb-2.5 flex gap-2.5"><p.Av uid={c.uid} s={28} /><div className="min-w-0 flex-1 border border-white/[.08] bg-[#0e151c] px-3 py-2 text-[14px]">
          <div className="flex items-baseline gap-2"><b className="font-normal text-cyan">{p.name(c.uid)}</b><small className="flex-1 text-[12px] text-[#aebdcc]">{`${ago(c.atISO)} ago`.replace("now ago", "just now")}</small>
            {(owner || c.uid === p.d.me) && <button type="button" onClick={() => void p.run({ action: "comment.delete", id: x.id, commentId: c.id }, true)} className="min-h-[28px] text-[13px] text-[#aebdcc] hover:text-bad">Delete</button>}</div>
          <div className="whitespace-pre-wrap break-words text-[#d6dde6]">{c.text}</div></div></div>)}
        <div className="flex flex-wrap gap-2"><textarea value={dr.cm} onChange={(e) => { const v = e.target.value; setDr((s) => ({ ...s, cm: v })); }} rows={2} maxLength={2000} placeholder="Write a comment" aria-label="Comment" className={`${fld} min-w-[240px] flex-1 resize-y py-2`} />
          <div className="flex flex-col gap-2"><select value="" aria-label="Tag someone, they get an alert" onChange={(e) => { const u = e.target.value; if (!u) return; setDr((s) => ({ ...s, tags: [...new Set([...s.tags, u])], cm: `${s.cm}${s.cm && !s.cm.endsWith(" ") ? " " : ""}@${p.name(u)} ` })); }} className={fld}><option value="">@ Tag someone</option>{team.filter((u) => u !== p.d.me).map((u) => <option key={u} value={u}>{p.name(u)}</option>)}</select>
            <button type="button" disabled={p.busy || !dr.cm.trim()} onClick={async () => { const sent = dr.cm; const r = await p.run({ action: "comment", id: x.id, text: sent, mentions: dr.tags.filter((u) => sent.includes("@" + p.name(u))) }, true); if (!r.error) setDr((s) => (s.cm === sent ? { ...s, cm: "", tags: [] } : s)); }} className={p.go}>Post</button></div></div></section>
      <section aria-label="Activity"><h3 className="m-0 mb-1 font-head text-[17px] font-bold text-cyan">Activity <span className="font-normal text-[#aebdcc]">started {day(x.createdAtISO.slice(0, 10))}, {PRI[x.priority][0].slice(2).toLowerCase()} priority</span></h3>
        {[...x.activity].reverse().slice(0, 12).map((a, i) => <div key={i} className="flex gap-2 border-b border-white/5 py-1.5 text-[13px] text-[#aeb9c4]"><i aria-hidden="true" className="w-5 text-center not-italic">{a.icon}</i><span className="min-w-0 flex-1 break-words">{a.text}</span><small className="whitespace-nowrap text-[12px] text-[#aebdcc]">{ago(a.atISO)}</small></div>)}</section>
    </div>
  </article>;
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
  const b = "border px-2.5 py-1.5 text-[11px] disabled:opacity-45";
  return <div className="w-full">
    <div className="grid grid-cols-3 gap-1.5" role="img" aria-label={`${p.name}: ${p.m.seenISO ? "seen, not joined yet" : "sent, not seen yet"}`}>{steps.map(([l, on]) => <span key={l} className={`text-[11px] ${on ? "text-white" : "text-dim"}`}><i className={`mb-1 block h-[5px] ${on ? "bg-cyan" : "bg-white/10"}`} />{l}</span>)}</div>
    <div className="mt-2 flex flex-wrap gap-1.5"><button type="button" disabled={p.busy || p.priv || wait > 0} onClick={p.onRemind} className={`${b} border-cyan text-cyan`}>{p.priv ? "Project is private" : wait ? `Remind in ${wait} min` : "Remind"}</button>
      <button type="button" disabled={p.busy} onClick={p.onCancel} className={`${b} border-white/25 text-white`}>Cancel invite</button></div></div>;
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

function ProjForm(p: { p: Partial<Proj>; cats: string[]; busy: boolean; btn: string; go: string; onClose: () => void; onSave: (v: Record<string, unknown>) => void; setToast: (t: [string, boolean]) => void }) {
  const [v, setV] = useState({ title: p.p.title ?? "", description: p.p.description ?? "", category: p.p.category ?? "Operations", priority: p.p.priority ?? "med", status: p.p.status ?? "planning", deadline: p.p.deadline ?? "", privacy: p.p.privacy ?? "invite", cover: p.p.cover ?? "" });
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
      <div><label htmlFor="pj-c" className={lbl}>CATEGORY</label><select id="pj-c" value={v.category} onChange={(e) => setV({ ...v, category: e.target.value })} className={fld}>{p.cats.map((c) => <option key={c}>{c}</option>)}</select></div>
      <div><label htmlFor="pj-dl" className={lbl}>DEADLINE (OPTIONAL)</label><input id="pj-dl" type="date" value={v.deadline} onChange={(e) => setV({ ...v, deadline: e.target.value })} className={fld} /></div>
      <div><label htmlFor="pj-s" className={lbl}>STATUS</label><select id="pj-s" value={v.status} onChange={(e) => setV({ ...v, status: e.target.value as Proj["status"] })} className={fld}>{Object.entries(STAT).map(([k, [l]]) => <option key={k} value={k}>{l}</option>)}</select></div>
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
