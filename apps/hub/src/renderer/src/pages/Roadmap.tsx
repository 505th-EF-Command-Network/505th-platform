import { useCallback, useEffect, useRef, useState } from "react";
import type { RoadData, RoadEmbed, RoadPoint } from "../../../preload/api";
import { askBox } from "../components/Confirm";
import { useOpenItem } from "../openItem";

/**
 * WORKSPACE → ROADMAP (approved mock 2026-12-22). Same data + rules as the website (lib/roadmap/core.ts).
 * Approved mock 2026-12-27: the Roadmap picture (made on the server, one for everyone and one for Patreon), the points per quarter, and
 * an editor (name, stage, target, pictures, bullet points, linked project). A linked project fills stage, date and percent by itself.
 * Supporters have no page: they see what Cortana posts in #patreon-net. Only Commander + Developer reveal points and send updates.
 * Send update: a post in #patreon-net (with the Patreon picture if you like) and, if you tick it, the public picture in #announcements.
 */
const STAGE = { done: ["Finished", "#22e07a"], now: ["Working on now", "#00d9ff"], next: ["Next", "#f59e0b"], later: ["Future", "#9fb0c0"] } as const;
const LIST = { staff: ["Staff only", "#aeb9c4", "Only staff with Roadmap access."], surprise: ["Surprise", "#f0d070", "Staff see it. Everybody else waits for the reveal."], sup: ["Patreon only", "#ff9d8a", "Goes in #patreon-net and the Patreon picture. The public picture only says CLASSIFIED."], all: ["Everyone", "#7ee2a0", "In both pictures, and in #patreon-net."] } as const;
/** Only Commander + Developer show a point to supporters or everyone. */
const locked = (k: RoadPoint["list"], now: RoadPoint["list"], boss: boolean) => !boss && k !== now && (k === "all" || (k === "sup" && now !== "all"));
const cell = "flex min-h-[44px] flex-[1_1_150px] items-center gap-2 text-[13px] text-[#aeb9c4]";
const PICK = ["title", "when", "stage", "list", "bullets", "images", "proj", "tease", "reveal"] as const;
const HELLO = "Here is what we are building for the 505th. Thank you for your support!";
type Draft = Pick<RoadPoint, (typeof PICK)[number]>;
const draftOf = (p: RoadPoint) => Object.fromEntries(PICK.map((k) => [k, p[k]])) as Draft;
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const fld = "min-h-[44px] w-full border border-cyan/30 bg-[#070a0f] px-3 py-2 text-[14px] text-white disabled:opacity-50";
const lbl = "flex flex-col gap-1 text-[13px] text-[#aebdcc]";
const btn = "min-h-[42px] border px-4 py-1.5 text-[13.5px] disabled:opacity-45";
const gold = "border-gold bg-gold font-bold text-[#171203]";

export function Roadmap() {
  const [d, setD] = useState<RoadData | null>(null);
  const [error, setError] = useState("");
  const [sel, setSel] = useState("");
  const [e, setE] = useState<Draft | null>(null);
  const [ver, setVer] = useState("");
  const [year, setYear] = useState<number | null>(null); // null = the year the server picks
  const [tab, setTab] = useState<number | null>(null); // quarter 1-4, 0 = no date or another year, null = the first with points
  const [name, setName] = useState("");
  const [send, setSend] = useState(false);
  const [bullet, setBullet] = useState("");
  const [back, setBack] = useState(false); // came back from Send: the keyboard goes to that button again
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState<[string, boolean] | null>(null);
  const cur = d?.points.find((p) => p.id === sel) ?? null;
  // What I opened (to know if I changed something, also after someone else saved).
  const base = useRef<Draft | null>(null);
  // Someone deleted this point while I was writing: my text counts as unsaved until I save it or throw it away.
  const [gone, setGone] = useState(false);
  const dirty = !!e && !!base.current && (gone || !same(e, base.current));
  const half = useRef(""); half.current = bullet.trim();
  const live = useRef({ sel, dirty, e }); live.current = { sel, dirty, e };
  const show = useCallback((p: RoadPoint | null) => { setGone(false); base.current = p ? draftOf(p) : null; setE(base.current); setVer(p?.version ?? ""); setSel(p?.id ?? ""); if (p?.id !== live.current.sel) setBullet(""); // same point refreshed: a half-written bullet point stays
    live.current = { sel: p?.id ?? "", dirty: false, e: base.current }; }, []);
  const hello = useRef({ sup: HELLO, all: "" }); // the messages stay if you leave the send page before sending
  const run = useRef(0), want = useRef("");
  /** soft = open that point only if nobody is typing here now. */
  const load = useCallback(async (open?: string, soft = false) => {
    if (open && soft) want.current = open; // a refresh in between must not cancel it
    const n = ++run.current;
    const r = await window.cn.hub.roadmap().catch(() => ({ error: "This page needs an app restart" }));
    if (n !== run.current) return;
    if (!r || "error" in r) { setError(r?.error ?? "No answer from the app"); return; }
    setD(r); setError("");
    if (!open && want.current) { open = want.current; soft = true; }
    want.current = "";
    if (soft && (live.current.dirty || half.current)) open = undefined;
    const L = live.current;
    if (!open && L.e && (L.dirty || half.current) && !r.points.some((p) => p.id === L.sel)) { // point deleted by someone: a half-written bullet joins the text that can be saved
      const e2 = half.current ? { ...L.e, bullets: [...L.e.bullets, { text: half.current, done: false }] } : L.e;
      setGone(true); setE(e2); setBullet(""); live.current = { sel: L.sel, dirty: true, e: e2 };
    }
    const id = open ?? live.current.sel;
    if (open || !live.current.dirty) show(r.points.find((p) => p.id === id) ?? r.points.find((p) => p.stage === "now") ?? r.points[0] ?? null);
  }, [show]);
  useEffect(() => {
    void load();
    let t: ReturnType<typeof setTimeout> | undefined;
    const off = window.cn.net.onTopic((x) => { if (x === "roadmap" || x === "projects_v2") { clearTimeout(t); t = setTimeout(() => void load(), 400); } });
    return () => { off(); clearTimeout(t); };
  }, [load]);
  useEffect(() => { if (!toast || !toast[1]) return; /* problems stay until you close them */ const t = setTimeout(() => setToast(null), 5000); return () => clearTimeout(t); }, [toast]);

  /** open = which point to show after it worked. keep = it was a save: what I typed in the meantime stays. */
  const act = async (body: Record<string, unknown>, open?: (id?: string) => string | undefined, keep?: Partial<Draft>) => {
    const at = sel, before = e;
    setBusy(true);
    const r = await window.cn.hub.roadmapAction(body).catch(() => ({ error: "No answer from the app" }) as { error?: string; msg?: string; id?: string; version?: string; saved?: Partial<Draft> });
    setBusy(false);
    setToast([r.error ?? r.msg ?? "Saved", !r.error && !(r as { warn?: boolean }).warn]);
    const now = live.current;
    if (!r.error && keep && now.sel === at && r.saved && r.version) {
      // Go on from exactly the version I saved. If someone else saves after me, my next save tells me.
      base.current = { ...draftOf(cur!), ...r.saved }; setVer(r.version);
      const next = !now.e || same(now.e, before) ? base.current : { ...now.e, ...keep };
      setE(next); live.current = { sel: at, dirty: !same(next, base.current), e: next };
    }
    await load(r.error ? undefined : open?.(r.id), body.action === "create" && !body.from); // without a point to open, unsaved text always stays
    return !r.error;
  };
  const leave = async () => (!live.current.dirty && !bullet.trim()) || (await askBox("LEAVE WITHOUT SAVING?\n\nYour changes to this point are not saved.", { go: "LEAVE", tone: "warn" }));
  // Opened from its project. The points may still be loading, or have just changed.
  useOpenItem("point", (id) => void (async () => {
    if (id === live.current.sel && !send) return;
    if (!(await leave())) return;
    show(cur); setBullet(""); half.current = "";
    setSend(false); seek.current = id;
    await load(id, true); // soft: text typed while it loads stays
  })());
  const pick = async (p: RoadPoint) => { if (p.id !== sel && (await leave())) { want.current = ""; show(p); } };
  // Opened from its project, or just added: go to its year and quarter.
  const seek = useRef("");
  useEffect(() => { const p = d?.points.find((x) => x.id === seek.current); if (!p) return; seek.current = ""; const y = Number(p.q.slice(0, 4)); if (y) setYear(y); setTab(y ? Number(p.q.slice(-1)) : 0); }, [d]);
  const save = (x: Partial<Draft> = {}) => act({ action: "save", id: sel, version: ver, ...e, ...x }, undefined, x);
  const up = (x: Partial<Draft>) => setE((o) => (o ? { ...o, ...x } : o));
  /** Someone deleted the point I was writing in: put my text in a new one. */
  const rescue = () => act({ action: "create", title: e?.title.trim() || "Recovered point", from: e && { ...e, title: e.title.trim() || "Recovered point" } }, (id) => id);
  const addBullet = () => { if (!bullet.trim() || !e) return; up({ bullets: [...e.bullets, { text: bullet.trim(), done: false }] }); setBullet(""); };
  const upload = async (files: File[]) => {
    const at = sel, room = 6 - (e?.images.length ?? 0);
    if (files.length > room) setToast([`A point can have 6 pictures. ${room ? `Only the first ${room} of these ${files.length} are added.` : "Remove one first."}`, false]);
    for (const f of files.slice(0, Math.max(0, room))) {
      if (!/^image\/(png|jpeg|webp)$/.test(f.type) || f.size > 10e6) { setToast([`${f.name}: PNG, JPG or WebP, up to 10 MB`, false]); continue; }
      setBusy(true);
      const r = await window.cn.hub.upload("505th_roadmap", f.name, f.type, new Uint8Array(await f.arrayBuffer())).catch(() => ({ error: "Upload failed" }) as { url?: string; error?: string });
      setBusy(false);
      if (!r.url) { setToast([r.error ?? "Upload failed", false]); continue; }
      if (live.current.sel !== at) return; // another point was opened meanwhile
      setE((o) => (o ? { ...o, images: [...o.images, r.url!].slice(0, 6) } : o));
    }
  };

  if (!d) return <main className="grid min-w-0 flex-1 place-items-center p-6 text-center text-[14px] text-dim">{error ? <div><p className="text-bad">⚠ {error}</p><button type="button" onClick={() => void load()} className={`${btn} border-cyan text-cyan`}>Try again</button></div> : "Loading…"}</main>;
  const note = toast && <div role="status" className={`fixed bottom-3 left-1/2 z-50 flex min-h-[44px] max-w-[90vw] -translate-x-1/2 items-center gap-3 border border-l-4 bg-panel px-5 py-3 text-[14px] font-bold ${toast[1] ? "border-ok text-ok" : "border-bad text-bad"}`}><span>{toast[1] ? "✓ " : "⚠ "}{toast[0]}</span>{!toast[1] && <button type="button" onClick={() => setToast(null)} className="min-h-[34px] border border-white/25 px-3 text-[13px] font-normal text-white">Close</button>}</div>;
  if (send && d.boss) return <main className="relative min-w-0 flex-1 overflow-auto px-6 py-5" aria-label="Send roadmap update"><SendUpdate d={d} note={hello} onBack={() => { setSend(false); setBack(true); }} onDone={(m, ok) => { setToast([m, ok]); void load(); }} />{note}</main>;

  const auto = cur && e && e.proj === cur.proj ? cur.byProj : 0;
  const Y = year ?? d.year, tabOf = (p: RoadPoint) => (p.q.startsWith(`${Y}-`) ? Number(p.q.slice(-1)) : 0);
  const T = tab ?? ([1, 2, 3, 4].find((q) => d.points.some((p) => tabOf(p) === q)) ?? 1), rows = d.points.filter((p) => tabOf(p) === T);
  const years = [...new Set([d.year - 1, d.year, d.year + 1, Y, ...d.points.map((p) => Number(p.q.slice(0, 4))).filter(Boolean)])].sort();
  /** Change one thing of a point in its row. It saves at once, or joins the text you are writing in that point. */
  const quick = (p: RoadPoint, x: Partial<Draft>) => { if (p.id === sel && dirty) up(x); else void act({ action: "save", id: p.id, version: p.version, ...draftOf(p), ...x }); };
  const del = async (p: RoadPoint) => { if (await askBox(`DELETE THIS POINT?\n\n"${p.title}" and its pictures go from the roadmap.${p.proj ? " The project stays." : ""} Posts already in Discord stay.`)) void act({ action: "delete", id: p.id, version: p.version }, p.id === sel ? () => d.points.find((x) => x.id !== p.id)?.id : undefined); };
  const addPoint = async () => {
    const title = name.trim();
    if (!title || !(await leave())) return;
    if (await act({ action: "create", title, from: { title, when: T ? `Q${T} ${Y}` : "", stage: "next", list: "staff", bullets: [], images: [], proj: "" } }, (id) => id)) setName("");
  };
  return (
    <main className="relative min-w-0 flex-1 overflow-auto px-6 py-5" aria-label="Roadmap">
      <div className="flex flex-wrap items-center gap-2.5"><h1 className="m-0 font-head text-[24px] font-bold tracking-[4px] text-cyan">ROADMAP</h1><span className="flex-1" />
        {d.boss && <button type="button" ref={(b) => { if (b && back) { b.focus(); setBack(false); } }} onClick={async () => { if (await leave()) { show(cur); setSend(true); } }} className={`${btn} border-gold bg-gold/20 text-[#f0d070]`}>Preview and send →</button>}</div>
      {error && <p role="alert" className="mb-0 mt-3 border-l-[3px] border-bad bg-bad/10 px-3 py-2 text-[13px] text-white">⚠ {error}</p>}
      <Picture d={d} year={Y} years={years} onYear={(y) => { setYear(y); setTab(null); }} />
      <section aria-label={`Points in ${Y}`} className="mt-5 flex flex-col gap-2">
        <div role="group" aria-label="Quarter" className="flex flex-wrap items-center gap-2"><h2 className="m-0 mr-2 font-head text-[19px] font-bold text-cyan">Points in {Y}</h2>
          {[1, 2, 3, 4, 0].map((q) => { const n = d.points.filter((p) => tabOf(p) === q).length; return <button key={q} type="button" aria-pressed={T === q} onClick={() => setTab(q)} className={`${btn} ${T === q ? "border-cyan bg-cyan/15 text-white" : "border-white/20 text-[#c6d0da]"}`}>{q ? `Q${q}` : "No date or another year"}{n ? ` (${n})` : ""}</button>; })}</div>
        {rows.map((p) => { const on = p.id === sel, name = `Quarter of ${p.title}`, mine = tabOf(p); return <div key={p.id} className={`flex flex-wrap items-center gap-x-3 gap-y-2 border px-3.5 py-2 ${on ? "border-cyan bg-cyan/10" : "border-white/10 bg-[#0e151c]"}`}>
          <button type="button" aria-expanded={on} onClick={() => void pick(p)} className="min-h-[44px] min-w-0 flex-[2_1_220px] text-left hover:underline"><b className="block break-words text-[16px] font-semibold text-white">{p.title}</b><span className="text-[13px] text-[#aeb9c4]">{p.off ? (p.byProj ? "Project cancelled, not in the picture" : "Not in the picture now") : [p.proj ? `Project: ${p.projName}` : "No project", p.pct !== null ? `${p.pct}%` : "", !mine && p.when ? p.when : ""].filter(Boolean).join(" · ")}</span></button>
          {p.byProj === 2 ? <span className={cell}>When<span className="text-white">{p.when}</span></span> : <label className={cell}>When<select aria-label={name} disabled={busy} value={mine ? `Q${mine} ${Y}` : p.when} onChange={(x) => quick(p, { when: x.target.value })} className={fld}>{!mine && p.when && <option value={p.when}>{p.when}</option>}<option value="">No date</option>{[1, 2, 3, 4].map((q) => <option key={q} value={`Q${q} ${Y}`}>Q{q} {Y}</option>)}</select></label>}
          {p.byProj ? <span className={cell}>Stage<span style={{ color: STAGE[p.stage][1] }}>{STAGE[p.stage][0]}</span></span> : <label className={cell}>Stage<select aria-label={`Stage of ${p.title}`} disabled={busy} value={p.stage} onChange={(x) => quick(p, { stage: x.target.value as Draft["stage"] })} className={fld}>{Object.entries(STAGE).map(([k, [l]]) => <option key={k} value={k}>{l}</option>)}</select></label>}
          <label className={cell}>Show<select aria-label={`Who sees ${p.title}`} disabled={busy} value={p.list} onChange={(x) => quick(p, { list: x.target.value as Draft["list"] })} className={fld} style={{ color: LIST[p.list][1] }}>{(Object.keys(LIST) as Draft["list"][]).map((k) => <option key={k} value={k} disabled={locked(k, p.list, d.boss)} style={{ color: "#fff" }}>{LIST[k][0]}</option>)}</select></label>
          {p.canDelete && <button type="button" disabled={busy} aria-label={`Delete ${p.title}`} onClick={() => void del(p)} className={`${btn} border-bad/60 text-bad`}>Delete</button>}</div>; })}
        {!rows.length && <p className="m-0 border border-white/10 bg-panel px-3.5 py-3 text-[14px] text-[#aeb9c4]">{d.points.length ? (T ? `No points in Q${T} ${Y}.` : "Every point has a date in this year.") : "No points yet. Add one here, or switch on Roadmap in a project."}</p>}
        <form onSubmit={(x) => { x.preventDefault(); void addPoint(); }} className="flex flex-wrap gap-2"><input aria-label="New point" value={name} maxLength={80} placeholder={T ? `Add a point to Q${T} ${Y} (starts on Staff only)` : "Add a point without a date (starts on Staff only)"} onChange={(x) => setName(x.target.value)} className={`${fld} min-w-0 flex-[1_1_240px]`} style={{ width: "auto" }} /><button type="submit" disabled={busy || !name.trim()} className={`${btn} border-cyan bg-cyan/10 text-cyan`}>＋ Add point</button></form>
      </section>
      {!cur && e && dirty && <div role="alert" className="mt-4 flex flex-col items-start gap-3 border border-amber bg-panel px-5 py-4 text-[14px] text-white"><b className="font-normal text-amber">Someone deleted &ldquo;{e.title}&rdquo; while you were writing.</b><span className="whitespace-pre-wrap break-words text-dim">{e.bullets.map((b) => `• ${b.text}`).join("\n")}</span>
        <div className="flex flex-wrap gap-2"><button type="button" disabled={busy} onClick={() => void rescue()} className={`${btn} border-cyan text-cyan`}>Save my text as a new point</button><button type="button" onClick={() => show(d.points[0] ?? null)} className={`${btn} border-white/20`}>Throw it away</button></div></div>}
      {cur && e && <div className="mt-4 flex flex-wrap items-start gap-4">
        <section aria-label="Point" className="flex min-w-0 flex-[3_1_460px] flex-col gap-4 border border-cyan/25 bg-panel px-5 py-4">
          <div className="flex flex-wrap gap-3">
            <label className={`${lbl} flex-[3_1_240px]`}>Name<input value={e.title} maxLength={80} onChange={(x) => up({ title: x.target.value })} className={fld} /></label>
            <label className={`${lbl} flex-[1_1_140px]`}>Stage{auto >= 1 ? ", from the project" : ""}<select value={e.stage} disabled={auto >= 1} onChange={(x) => up({ stage: x.target.value as Draft["stage"] })} className={fld}>{Object.entries(STAGE).map(([k, [l]]) => <option key={k} value={k}>{l}</option>)}</select></label>
            <label className={`${lbl} flex-[1_1_110px]`}>Target{auto === 2 ? ", from the project" : ""}<input value={e.when} disabled={auto === 2} maxLength={24} placeholder="Mar 2027, Q2 2027…" onChange={(x) => up({ when: x.target.value })} className={fld} /></label>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-[13px] text-dim">Place in this stage
            <button type="button" disabled={busy || dirty} onClick={() => void act({ action: "move", id: sel, dir: "earlier" })} className={`${btn} border-white/20`}>← Earlier</button><button type="button" disabled={busy || dirty} onClick={() => void act({ action: "move", id: sel, dir: "later" })} className={`${btn} border-white/20`}>Later →</button></div>
          <div className="flex flex-col gap-2"><h2 className="m-0 font-head text-[17px] font-bold text-cyan">Pictures</h2>
            <div className="grid grid-cols-[repeat(auto-fill,minmax(150px,1fr))] gap-2.5" onDragOver={(x) => x.preventDefault()} onDrop={(x) => { x.preventDefault(); void upload([...x.dataTransfer.files]); }}>
              {e.images.map((u, i) => <figure key={u} className="relative m-0 aspect-[16/10] overflow-hidden border border-cyan/30 bg-[#10212c]"><img src={u} alt={`Picture ${i + 1} of ${e.title}`} className="h-full w-full object-cover" />
                <figcaption className="absolute inset-x-0 bottom-0 flex items-center gap-1 bg-black/75 px-1.5 text-[12px]">{i === 0 ? <span className="flex-1 text-cyan">Cover</span> : <button type="button" onClick={() => up({ images: [u, ...e.images.filter((x) => x !== u)] })} className="min-h-[34px] flex-1 text-left text-white hover:underline">Make cover</button>}
                  <button type="button" aria-label={`Remove picture ${i + 1}`} onClick={() => up({ images: e.images.filter((x) => x !== u) })} className="min-h-[34px] px-2 text-bad hover:underline">Remove</button></figcaption></figure>)}
              {e.images.length < 6 && <label className="relative grid aspect-[16/10] cursor-pointer place-items-center border-2 border-dashed border-cyan/50 text-[14px] text-cyan focus-within:outline focus-within:outline-2 focus-within:outline-amber hover:bg-cyan/5">{busy ? "Please wait…" : "＋ Upload or drop"}<input type="file" accept="image/png,image/jpeg,image/webp" multiple disabled={busy} className="sr-only" onChange={(x) => { void upload([...(x.target.files ?? [])]); x.target.value = ""; }} /></label>}
            </div><span className="text-[13px] text-[#aebdcc]">PNG, JPG or WebP, up to 10 MB each. The cover goes in the Discord post when supporters may see the point.</span></div>
          <div className="flex flex-col gap-2"><h2 className="m-0 font-head text-[17px] font-bold text-cyan">What is in it</h2>
            {e.bullets.map((b, i) => <div key={i} className="flex items-center gap-2 border border-white/[.08] bg-[#0e151c] pl-3"><label className="flex min-h-[44px] flex-1 cursor-pointer items-center gap-3 text-[14px] text-white"><input type="checkbox" checked={b.done} onChange={() => up({ bullets: e.bullets.map((x, j) => (j === i ? { ...x, done: !x.done } : x)) })} className="h-5 w-5 accent-[#22e07a]" /><span className="min-w-0 break-words">{b.text}</span></label>
              <button type="button" aria-label={`Remove ${b.text}`} onClick={() => up({ bullets: e.bullets.filter((_, j) => j !== i) })} className="min-h-[44px] px-3 text-[13px] text-dim hover:text-bad">✕</button></div>)}
            {e.bullets.length < 20 && <div className="flex gap-2"><input aria-label="New bullet point" placeholder="Add a bullet point" value={bullet} maxLength={160} onChange={(x) => setBullet(x.target.value)} onKeyDown={(x) => { if (x.key === "Enter") { x.preventDefault(); addBullet(); } }} className={fld} /><button type="button" onClick={addBullet} className={`${btn} border-cyan text-cyan`}>Add</button></div>}</div>
          <label className={lbl}>Linked project, fills stage, date and progress by itself{cur.pct !== null && e.proj === cur.proj ? ` (${cur.pct}% done)` : ""}<select value={e.proj} onChange={(x) => up({ proj: x.target.value })} className={fld}><option value="">No project</option>
            {cur.proj && !d.projects.some((x) => x.id === cur.proj) && <option value={cur.proj}>{cur.projName}</option>}{d.projects.map((x) => <option key={x.id} value={x.id}>{x.title}</option>)}</select></label>
          <div className="sticky bottom-0 -mx-5 -mb-4 flex flex-wrap items-center gap-2.5 border-t border-cyan/25 bg-panel px-5 py-3">
            <button type="button" disabled={busy || !dirty} onClick={() => void save()} className={`${btn} border-cyan bg-cyan/15 text-cyan`}>Save</button><button type="button" disabled={busy || !dirty} onClick={() => show(cur)} className={`${btn} border-white/20 text-white`}>Undo changes</button>
            <span role="status" className={`text-[13px] ${dirty ? "text-amber" : "text-dim"}`}>{dirty ? "Not saved yet" : cur.updatedBy ? `Saved by ${cur.updatedBy}` : "Saved"}</span><span className="flex-1" /></div>
        </section>
        <section aria-label="Which list is it on" className="flex min-w-0 flex-[2_1_320px] flex-col gap-3 border border-gold/60 bg-[#12100a] px-5 py-4">
          <h2 className="m-0 font-head text-[19px] font-bold text-[#f0d070]">Which list is it on?</h2>
          <fieldset className="m-0 flex flex-col gap-2 border-0 p-0"><legend className="p-0 pb-2 text-[13px] text-[#b9b39f]">New points start on Staff only, so nothing leaks by mistake.</legend>
            {(Object.keys(LIST) as Draft["list"][]).map((k) => { const on = e.list === k, off = locked(k, cur.list, d.boss); return <label key={k} className={`flex gap-3 border px-3 py-2.5 ${off ? "opacity-50" : "cursor-pointer"} ${on ? "border-gold bg-gold/15" : "border-white/15"}`}><input type="radio" name="road-list" checked={on} disabled={off} onChange={() => up({ list: k })} className="mt-0.5 h-5 w-5 shrink-0 accent-[#c9a227]" /><span><b className="block text-[16px] font-normal" style={{ color: LIST[k][1] }}>{LIST[k][0]}</b><span className="text-[13px] text-[#c9c4b4]">{LIST[k][2]}{off ? " Only Commander and Developer can pick this." : ""}</span></span></label>; })}</fieldset>
          {e.list === "surprise" && <div className="flex flex-col gap-3 border-t border-gold/40 pt-3.5">
            <label className={lbl}>Until the reveal, others see<select value={e.tease ? "yes" : "no"} onChange={(x) => up({ tease: x.target.value === "yes" })} className={fld}><option value="yes">A CLASSIFIED line, no name or picture</option><option value="no">Nothing at all</option></select></label>
            <label className={lbl}>Reveal date (empty = we reveal it ourselves)<input type="date" value={e.reveal} disabled={!d.boss} onChange={(x) => up({ reveal: x.target.value })} className={fld} style={{ colorScheme: "dark" }} /></label>
            <p className="m-0 text-[12.5px] leading-relaxed text-[#b9b39f]">It moves to Patreon only automatically on this date (Pacific time). Nothing is posted: Commander and Developer get an alert to send the update.</p>
            {d.boss && <button type="button" disabled={busy} onClick={async () => { if (await askBox("REVEAL THIS POINT?\n\nIt moves to Patreon only. Supporters see it when you send the next update.", { go: "REVEAL" })) void save({ list: "sup", reveal: "" }); }} className={`${btn} ${gold}`}>Reveal now</button>}</div>}
          {!d.boss && <p className="m-0 text-[12.5px] text-[#b9b39f]">Only Commander and Developer can show points to others and send updates.</p>}
        </section></div>}
      {note}
    </main>
  );
}

/** The Roadmap picture as the server draws it. It is made again only when something in it changed. */
function Picture(p: { d: RoadData; year: number; years: number[]; onYear: (y: number) => void}) {
  const [kind, setKind] = useState<"public" | "patreon">("public");
  const got = useRef(new Map<string, { hash: string; png: string; alt: string }>());
  const [state, setState] = useState<"" | "busy" | string>("busy");
  const [seen, setSeen] = useState(0); // the page is on screen again
  const run = useRef(0), key = `${kind}-${p.year}`, now = got.current.get(key), here = () => document.documentElement.dataset.page === "panel-roadmap";
  useEffect(() => { const o = new MutationObserver(() => { if (here()) setSeen((n) => n + 1); }); o.observe(document.documentElement, { attributes: true, attributeFilter: ["data-page"] }); return () => o.disconnect(); }, []);
  const data = JSON.stringify([p.d.today, p.d.points.map((x) => [x.version, x.rev, x.off])]);
  useEffect(() => {
    if (!here()) return;
    const n = ++run.current;
    setState("busy");
    const t = setTimeout(async () => {
      const r = await window.cn.hub.roadmapAction({ action: "picture", kind, year: p.year, have: got.current.get(key)?.hash }).catch(() => ({ error: "No answer from the app" }) as { error?: string; hash?: string; png?: string; alt?: string });
      if (n !== run.current) return;
      if (r.png && r.hash) got.current.set(key, { hash: r.hash, png: r.png, alt: r.alt ?? "" });
      setState(r.error ?? "");
    }, 300);
    return () => clearTimeout(t);
  }, [key, data, seen]); // eslint-disable-line react-hooks/exhaustive-deps
  const src = now ? `data:image/png;base64,${now.png}` : "", n = (l: RoadPoint["list"]) => p.d.points.filter((x) => x.list === l && !x.off && (l === "surprise" ? x.tease : l !== "all" || x.q.startsWith(`${p.year}-`))).length, none = p.d.points.filter((x) => !x.off && x.list === "all" && !x.q).length;
  const save = () => { const a = document.createElement("a"); a.href = src; a.download = `505th_Roadmap_${p.year}${kind === "patreon" ? "_Patreon" : ""}.png`; a.click(); };
  return <section aria-label="Roadmap picture" className="mt-4 flex flex-col gap-2">
    <div className="flex flex-wrap items-center gap-2"><div role="group" aria-label="Which picture" className="flex flex-wrap gap-2">{([["public", "For everyone"], ["patreon", "For Patreon"]] as const).map(([k, l]) => <button key={k} type="button" aria-pressed={kind === k} onClick={() => setKind(k)} className={`${btn} ${kind === k ? "border-cyan bg-cyan/15 text-white" : "border-white/20 text-[#c6d0da]"}`}>{l}</button>)}</div>
      <label className="flex items-center gap-2 text-[13.5px] text-[#aebdcc]">Year<select value={p.year} onChange={(x) => p.onYear(Number(x.target.value))} className={`${fld} w-auto`}>{p.years.map((y) => <option key={y}>{y}</option>)}</select></label><span className="flex-1" />
      <button type="button" disabled={!now || !!state} onClick={save} className={`${btn} border-cyan text-cyan`}>Download picture</button></div>
    <div className="relative aspect-video w-full overflow-hidden border border-cyan/35 bg-[#020a14]" aria-busy={state === "busy"}>
      {src && <img src={src} alt={now?.alt} className={`h-full w-full ${state ? "opacity-50" : ""}`} />}
      {state && <div role="status" className="absolute inset-0 grid place-items-center text-[15px] text-white"><span className="border border-cyan/40 bg-[#04121f] px-4 py-2">{state === "busy" ? "Making the picture…" : <>⚠ {state} <button type="button" onClick={() => setSeen((x) => x + 1)} className="ml-2 text-cyan underline">Try again</button></>}</span></div>}</div>
    <p className="m-0 text-[13px] text-[#aebdcc]">{kind === "public" ? `Everyone sees ${n("all")} point${n("all") === 1 ? "" : "s"} in ${p.year}. ${n("sup")} Patreon only and ${n("surprise")} surprise${n("surprise") === 1 ? "" : "s"} stay CLASSIFIED.` : `Supporters also see the names of ${n("sup")} Patreon only point${n("sup") === 1 ? "" : "s"}. Surprises stay secret.`} Staff only is never in a picture.{none ? ` ${none} for everyone ha${none === 1 ? "s" : "ve"} no quarter, so ${none === 1 ? "it is" : "they are"} not in the picture.` : ""}</p></section>;
}

/** Discord text → bold / underlined lines. Escapes and hidden characters are removed, as Discord does. */
function Desc({ text }: { text: string }) {
  const un = (s: string) => s.replace(/\\([\\*_~`|>#[\]])/g, "$1").replace(/\u200b/g, "");
  return <div className="flex flex-col">{text.split("\n").map((l, i) => { const u = /^__(.+)__$/.exec(l); return <span key={i} className="min-h-[1.4em] whitespace-pre-wrap break-words">{u ? <u>{un(u[1]!)}</u> : l.split(/((?<!\\)\*\*.+?(?<!\\)\*\*)/).map((s, j) => (/^\*\*.+\*\*$/.test(s) ? <b key={j} className="font-semibold text-white">{un(s.slice(2, -2))}</b> : un(s)))}</span>; })}</div>;
}
function Card({ e, ping, pics }: { e: RoadEmbed; ping?: boolean; pics: Pics }) {
  const pic = e.pic ? Object.values(pics).find((x) => x?.hash === e.pic) : null;
  return <div className="bg-[#313338] p-5 text-[15px] leading-[1.45] text-[#dbdee1]" style={{ fontFamily: "'Segoe UI', system-ui, sans-serif" }}><b className="font-semibold text-white">Cortana</b> <span className="rounded-[3px] bg-[#4752c4] px-1 text-[11px] text-white">APP</span>
    {ping && <div className="mt-1 text-[#c9cdfb]">@Office of Naval Intelligence</div>}
    <div className="mt-2 flex flex-col gap-3 rounded border border-l-4 border-[#1e1f22] border-l-gold bg-[#2b2d31] px-4 py-3.5"><b className="text-[17px] font-semibold text-white">{e.title}</b>{e.description && <Desc text={e.description} />}{e.pic && (pic ? <img src={`data:image/png;base64,${pic.png}`} alt={pic.alt} className="w-full rounded" /> : <span className="grid aspect-video w-full place-items-center rounded bg-[#020a14] text-[14px] text-white">Making the picture…</span>)}{e.image && <img src={e.image} alt="Cover of the first point that has one" className="max-h-[420px] w-full rounded object-contain" />}</div></div>;
}

type Pics = Partial<Record<"public" | "patreon", { hash: string; png: string; alt: string }>>;
const ORDER = ["now", "next", "later", "done"];
function SendUpdate(p: { d: RoadData; note: { current: { sup: string; all: string } }; onBack: () => void; onDone: (msg: string, ok: boolean) => void }) {
  const sup = p.d.points.filter((x) => !x.off && (x.list === "sup" || x.list === "all")).sort((a, b) => ORDER.indexOf(a.stage) - ORDER.indexOf(b.stage));
  // Ticked at the start: what they have not seen yet. Work that was finished before this quarter is not news.
  const quarter = `${p.d.today.slice(0, 4)}-${Math.ceil(Number(p.d.today.slice(5, 7)) / 3)}`;
  const [ids, setIds] = useState(() => sup.filter((x) => x.post !== "sent" && !(x.stage === "done" && x.q && x.q < quarter)).map((x) => x.id));
  const [message, setMessage] = useState(p.note.current.sup);
  const [note, setNote] = useState(p.note.current.all || `Here is our development roadmap for ${p.d.year}.`);
  const [o, setO] = useState({ post: true, ping: true, pin: true, pic: true, pub: false }); // #announcements is off until you tick it
  const [pics, setPics] = useState<Pics>({});
  const [pv, setPv] = useState<{ update?: RoadEmbed | null; pinned?: RoadEmbed | null; pub?: RoadEmbed | null; hash?: string } | null>(null);
  const [err, setErr] = useState("");
  const [fail, setFail] = useState(""); // what went wrong when sending: stays until the next try
  const [armed, setArmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [again, setAgain] = useState(0);
  const head = useRef<HTMLHeadingElement>(null);
  useEffect(() => head.current?.focus(), []);
  const run = useRef(0);
  const use = ids.filter((i) => sup.some((x) => x.id === i));
  const body = { ids: use, message, note, ...o }, key = JSON.stringify([body, p.d.points.map((x) => [x.version, x.rev, x.off]), p.d.today, again]);
  // The preview comes from the server: it is exactly what Cortana posts.
  useEffect(() => {
    setPv(null); setArmed(false);
    const n = ++run.current;
    const t = setTimeout(async () => {
      const r = await window.cn.hub.roadmapAction({ action: "preview", ...body }).catch(() => ({ error: "No answer from the app" }) as { error?: string; update?: RoadEmbed | null; pinned?: RoadEmbed | null; pub?: RoadEmbed | null; hash?: string });
      if (n !== run.current) return;
      setErr(r.error ?? ""); setPv(r.error ? null : r);
    }, 350);
    return () => clearTimeout(t);
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  // The pictures of this preview.
  useEffect(() => {
    let off = false;
    for (const [kind, hash] of [["patreon", pv?.update?.pic ?? pv?.pinned?.pic], ["public", pv?.pub?.pic]] as const) if (hash && pics[kind]?.hash !== hash) void window.cn.hub.roadmapAction({ action: "picture", kind, year: p.d.year })
      .catch(() => ({ error: "No answer from the app" }) as { error?: string; hash?: string; png?: string; alt?: string })
      .then((r) => { if (off) return; if (r.png && r.hash === hash) setPics((x) => ({ ...x, [kind]: { hash, png: r.png!, alt: r.alt ?? "" } })); else setErr(r.error ?? "The roadmap changed. Make a new preview."); });
    return () => { off = true; };
  }, [pv]); // eslint-disable-line react-hooks/exhaustive-deps
  const wait = ([pv?.update?.pic, pv?.pinned?.pic, pv?.pub?.pic]).some((h) => h && !Object.values(pics).some((x) => x?.hash === h)); // you see the picture before you can send it
  const hidden = { s: p.d.points.filter((x) => x.list === "surprise").length, t: p.d.points.filter((x) => x.list === "staff").length };
  // An older website answers without the pictures: then don't send something else than you ticked.
  const old = !!pv && ((o.pub && !pv.pub?.pic) || (o.pic && ((o.post && !pv.update?.pic) || (o.pin && !pv.pinned?.pic))));
  const goes = [o.post || o.pin ? `#patreon-net${o.post && o.ping ? " with ping" : ""}` : "", o.pub ? "#announcements" : ""].filter(Boolean).join(" + ");
  const why = old ? "The website must be updated first" : !o.post && !o.pin && !o.pub ? "Pick where to send it" : o.post && !use.length ? "Pick at least one point" : (o.post || o.pin) && !sup.length ? "No points for supporters yet" : "";
  const send = async () => {
    if (!armed) { setArmed(true); return; }
    setBusy(true); setFail("");
    const r = await window.cn.hub.roadmapAction({ action: "send", ...body, hash: pv?.hash }).catch(() => ({ error: "No answer from the app. Press Send again: it is never posted twice." }) as { error?: string; msg?: string; warn?: boolean; failed?: boolean; sent?: string[] });
    setBusy(false); setArmed(false);
    if (r.error || r.failed) { // one part failed: stay here with only that part ticked
      if (r.sent?.includes("sup")) setO((x) => ({ ...x, post: false, pin: false }));
      if (r.sent?.includes("pub")) setO((x) => ({ ...x, pub: false }));
      setFail(r.error ?? r.msg ?? ""); p.onDone(r.error ?? r.msg ?? "", false); return;
    }
    p.note.current = { sup: HELLO, all: "" };
    p.onDone(r.msg ?? "Sent", !r.warn); p.onBack();
  };
  const check = "flex min-h-[44px] cursor-pointer items-center gap-3 text-[14px] text-white";
  const box = "h-[22px] w-[22px] shrink-0 accent-[#00d9ff]";
  return <fieldset disabled={busy} className="m-0 min-w-0 border-0 p-0">
    <button type="button" onClick={p.onBack} className="min-h-[40px] text-[13.5px] text-cyan hover:underline">← Back to roadmap</button>
    <h1 ref={head} tabIndex={-1} className="mb-2 mt-1 outline-none font-head text-[24px] font-bold tracking-[4px] text-cyan">SEND ROADMAP UPDATE</h1>
    <p className="mb-5 mt-0 text-[14px] text-[#c6d0da]">Opening this page sends nothing. Check the Discord post here first. To send it, press the Send button at the bottom two times.</p>
    <div className="flex flex-wrap items-start gap-6">
      <section aria-label="Update" className="flex min-w-0 flex-[1_1_440px] flex-col gap-5">
        <div className="flex flex-col gap-1.5"><h2 className="m-0 text-[16px] font-normal text-white">Points to include</h2>
          {sup.map((x) => <label key={x.id} className={`${check} border border-white/[.12] bg-panel px-3.5 py-1.5`}><input type="checkbox" className={box} checked={use.includes(x.id)} onChange={() => setIds(use.includes(x.id) ? use.filter((i) => i !== x.id) : [...use, x.id])} /><span className="min-w-0 flex-1 break-words">{x.title}{x.pct !== null && x.stage !== "done" ? `: ${x.pct}% done` : ""}</span><span className="text-[13px] text-dim">{x.post === "sent" ? "Already sent" : x.post === "changed" ? "Changed" : "New"}</span></label>)}
          {!sup.length && <p className="m-0 border border-white/10 bg-panel px-3.5 py-3 text-[14px] text-dim">No point is for supporters yet.</p>}
          {hidden.s + hidden.t > 0 && <p className="m-0 border border-gold/60 bg-[#12100a] px-3.5 py-2.5 text-[13.5px] text-[#f0d070]">{hidden.s + hidden.t} can't be picked: {hidden.s} Surprise, {hidden.t} Staff only. Their names never go in a post.</p>}</div>
        <label className="flex flex-col gap-1.5 text-[16px] text-white">Message for supporters<textarea rows={3} maxLength={1500} value={message} disabled={!o.post} onChange={(x) => { p.note.current.sup = x.target.value; setMessage(x.target.value); }} className={fld} /></label>
        <div className="flex flex-col"><h2 className="m-0 mb-1 text-[16px] font-normal text-white">Send to #patreon-net</h2>
          <label className={check}><input type="checkbox" className={box} checked={o.post} onChange={() => setO({ ...o, post: !o.post })} />New post</label>
          <label className={`${check} border-l-[3px] border-amber bg-amber/10 px-3 ${o.post ? "" : "opacity-50"}`}><input type="checkbox" className={box} disabled={!o.post} checked={o.post && o.ping} onChange={() => setO({ ...o, ping: !o.ping })} />Ping all supporters (@Office of Naval Intelligence)</label>
          <label className={check}><input type="checkbox" className={box} checked={o.pin} onChange={() => setO({ ...o, pin: !o.pin })} />Update the pinned roadmap post</label>
          <label className={`${check} ${o.post || o.pin ? "" : "opacity-50"}`}><input type="checkbox" className={box} disabled={!o.post && !o.pin} checked={(o.post || o.pin) && o.pic} onChange={() => setO({ ...o, pic: !o.pic })} />Show the Patreon picture in {o.post && o.pin ? "both" : "it"}</label></div>
        <div className="flex flex-col gap-1.5 border border-white/[.12] bg-panel px-3.5 py-2"><h2 className="m-0 text-[16px] font-normal text-white">Send to #announcements</h2>
          <label className={check}><input type="checkbox" className={box} checked={o.pub} onChange={() => setO({ ...o, pub: !o.pub })} />Post the public picture (everyone sees it, no ping)</label>
          {o.pub && <label className="flex flex-col gap-1.5 pb-1.5 text-[14px] text-white">Message for everyone<textarea rows={2} maxLength={1000} value={note} onChange={(x) => { p.note.current.all = x.target.value; setNote(x.target.value); }} className={fld} /></label>}</div>
        {fail && fail !== err && <p role="alert" className="m-0 border-l-[3px] border-bad bg-bad/10 px-3 py-2 text-[13.5px] text-white">⚠ {fail}</p>}
        {err && <p role="alert" className="m-0 border-l-[3px] border-bad bg-bad/10 px-3 py-2 text-[13.5px] text-white">⚠ {err} <button type="button" onClick={() => setAgain((x) => x + 1)} className="text-cyan underline">New preview</button></p>}
        <button type="button" disabled={busy || !pv || wait || !!why} onClick={() => void send()} className={`${btn} min-h-[50px] text-[17px] ${gold}`}>{busy ? "Sending…" : why || (!pv ? (err ? "Preview unavailable" : "Making the preview…") : wait ? (err ? "Picture unavailable" : "Making the picture…") : armed ? `Press again to send to ${goes}` : "Send update")}</button>
      </section>
      <section aria-label="Discord preview" className="flex min-w-0 flex-[1_1_440px] flex-col gap-2">
        <h2 className="m-0 text-[16px] font-normal text-white">Discord preview</h2>
        {o.post && pv?.update && <><span className="text-[13px] text-dim">#patreon-net, new post</span><Card e={pv.update} ping={o.ping} pics={pics} /></>}
        {o.pin && pv?.pinned && <><span className="mt-2 text-[13px] text-dim">#patreon-net, pinned post with the whole roadmap (no ping)</span><Card e={pv.pinned} pics={pics} /></>}
        {o.pub && pv?.pub && <><span className="mt-2 text-[13px] text-dim">#announcements (no ping)</span><Card e={pv.pub} pics={pics} /></>}
        {!pv && <p className="m-0 bg-[#313338] p-5 text-[14px] text-[#b5bac1]">{err ? "Preview unavailable" : "Making the preview…"}</p>}
      </section></div></fieldset>;
}
