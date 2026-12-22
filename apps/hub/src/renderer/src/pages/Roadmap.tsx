import { useCallback, useEffect, useRef, useState } from "react";
import type { RoadData, RoadEmbed, RoadPoint } from "../../../preload/api";
import { askBox } from "../components/Confirm";
import { useOpenItem } from "../openItem";

/**
 * WORKSPACE → ROADMAP (approved mock 2026-12-22). Same data + rules as the website (lib/roadmap/core.ts).
 * The route of points, an editor (name, stage, target, pictures, bullet points, linked project) and which list a point is on.
 * Supporters have no page: they see what Cortana posts in #patreon-net. Only Commander + Developer reveal points and send updates.
 */
const STAGE = { done: ["Finished", "#22e07a"], now: ["Working on now", "#00d9ff"], next: ["Next", "#f59e0b"], later: ["Future", "#9fb0c0"] } as const;
const LIST = { staff: ["Staff only", "#aeb9c4", "Only staff with Roadmap access."], surprise: ["Surprise", "#f0d070", "Staff see it. Supporters wait for the reveal."], sup: ["Supporters", "#ff9d8a", "Goes in #patreon-net updates. Patreon supporters see it there."] } as const;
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
  const [view, setView] = useState<"staff" | "sup">("staff");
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
  const hello = useRef(HELLO); // the message stays if you leave the send page before sending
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
    setSend(false); setView("staff");
    await load(id, true); // soft: text typed while it loads stays
  })());
  const pick = async (p: RoadPoint) => { if (p.id !== sel && (await leave())) { want.current = ""; show(p); } };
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
  if (send && d.boss) return <main className="min-w-0 flex-1 overflow-auto px-6 py-5" aria-label="Send roadmap update"><SendUpdate d={d} note={hello} onBack={() => { setSend(false); setBack(true); }} onDone={(m, ok) => { setToast([m, ok]); void load(); }} />{note}</main>;

  const route = d.points.filter((p) => view === "staff" || p.list === "sup" || (p.list === "surprise" && p.tease));
  const classified = route.filter((p) => p.list === "surprise").length;
  return (
    <main className="min-w-0 flex-1 overflow-auto px-6 py-5" aria-label="Roadmap">
      <div className="flex flex-wrap items-center gap-2.5"><h1 className="m-0 font-head text-[24px] font-bold tracking-[4px] text-cyan">ROADMAP</h1><span className="flex-1" />
        <button type="button" disabled={busy} onClick={async () => { if (await leave()) void act({ action: "create" }, (id) => id); }} className={`${btn} border-cyan bg-cyan/10 text-cyan`}>＋ Add point</button>
        {d.boss && <button type="button" ref={(b) => { if (b && back) { b.focus(); setBack(false); } }} onClick={async () => { if (await leave()) { show(cur); setSend(true); } }} className={`${btn} border-gold bg-gold/20 text-[#f0d070]`}>Send update to supporters →</button>}</div>
      {error && <p role="alert" className="mb-0 mt-3 border-l-[3px] border-bad bg-bad/10 px-3 py-2 text-[13px] text-white">⚠ {error}</p>}
      <div role="group" aria-label="See the roadmap as" className="my-4 flex flex-wrap items-center gap-2 text-[13.5px]"><span className="text-[#aebdcc]">See it as</span>
        {([["staff", "Staff"], ["sup", "Supporter"]] as const).map(([k, l]) => <button key={k} type="button" aria-pressed={view === k} onClick={() => setView(k)} className={`${btn} ${view === k ? "border-cyan bg-cyan/15 text-white" : "border-white/20 text-dim"}`}>{l}</button>)}
        {view === "sup" && <span role="status" className="text-amber">{d.points.length - route.length} hidden from them, {classified} shown as CLASSIFIED</span>}</div>
      <section aria-label="Route" className="relative overflow-x-auto border border-cyan/25 bg-panel px-2.5 pb-4 pt-5">
        {!route.length && <p className="m-0 py-6 text-center text-[14px] text-dim">{d.points.length ? "Supporters can't see any point yet." : "No points yet. Press ＋ Add point."}</p>}
        <div className="flex" style={{ minWidth: route.length * 118 }}>{route.map((p, i) => { const t = view === "sup" && p.list === "surprise", c = STAGE[p.stage][1], on = p.id === sel, started = p.stage === "done" || p.stage === "now";
          return <button key={p.id} type="button" aria-pressed={on} onClick={() => void pick(p)} className={`flex min-w-0 flex-1 flex-col items-center gap-2 px-0 pb-2.5 pt-1.5 text-center hover:bg-cyan/5 ${on ? "bg-cyan/10" : ""}`}>
            <span className="min-h-[18px] text-[12.5px] text-[#aeb9c4]">{t ? "Soon" : p.when}</span>
            <span aria-hidden="true" className="flex w-full items-center"><i className="h-[3px] flex-1" style={{ background: i === 0 ? "transparent" : started ? "#22e07a" : "#33424f" }} /><i className="h-[22px] w-[22px] rotate-45 border-[3px]" style={{ borderColor: c, background: started ? c : "#0b1016" }} /><i className="h-[3px] flex-1" style={{ background: i === route.length - 1 ? "transparent" : p.stage === "done" ? "#22e07a" : "#33424f" }} /></span>
            <b className="w-full break-words px-2 pt-1 font-head text-[16px] leading-tight text-white">{t ? "CLASSIFIED" : p.title}</b>
            <span className="text-[13px]" style={{ color: c }}>{STAGE[p.stage][0]}</span>
            <span className="text-[12.5px]" style={{ color: LIST[p.list][1] }}>{view === "staff" ? LIST[p.list][0] : ""}{!t && p.pct !== null && p.stage !== "done" ? `${view === "staff" ? " · " : ""}${p.pct}%` : ""}</span>
            </button>; })}</div>
        <div className="flex flex-wrap gap-x-5 gap-y-1 px-3 pt-3 text-[12.5px] text-[#aeb9c4]">{Object.values(STAGE).map(([l, c], i) => <span key={l}><span style={{ color: c }}>{i < 2 ? "◆" : "◇"}</span> {l}</span>)}</div>
      </section>
      {!cur && e && dirty && <div role="alert" className="mt-4 flex flex-col items-start gap-3 border border-amber bg-panel px-5 py-4 text-[14px] text-white"><b className="font-normal text-amber">Someone deleted &ldquo;{e.title}&rdquo; while you were writing.</b><span className="whitespace-pre-wrap break-words text-dim">{e.bullets.map((b) => `• ${b.text}`).join("\n")}</span>
        <div className="flex flex-wrap gap-2"><button type="button" disabled={busy} onClick={() => void rescue()} className={`${btn} border-cyan text-cyan`}>Save my text as a new point</button><button type="button" onClick={() => show(d.points[0] ?? null)} className={`${btn} border-white/20`}>Throw it away</button></div></div>}
      {cur && e && <div className="mt-4 flex flex-wrap items-start gap-4">
        <section aria-label="Point" className="flex min-w-0 flex-[3_1_460px] flex-col gap-4 border border-cyan/25 bg-panel px-5 py-4">
          <div className="flex flex-wrap gap-3">
            <label className={`${lbl} flex-[3_1_240px]`}>Name<input value={e.title} maxLength={80} onChange={(x) => up({ title: x.target.value })} className={fld} /></label>
            <label className={`${lbl} flex-[1_1_140px]`}>Stage<select value={e.stage} onChange={(x) => up({ stage: x.target.value as Draft["stage"] })} className={fld}>{Object.entries(STAGE).map(([k, [l]]) => <option key={k} value={k}>{l}</option>)}</select></label>
            <label className={`${lbl} flex-[1_1_110px]`}>Target<input value={e.when} maxLength={24} placeholder="Jan, Spring…" onChange={(x) => up({ when: x.target.value })} className={fld} /></label>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-[13px] text-dim">Place in this stage
            <button type="button" disabled={busy || dirty} onClick={() => void act({ action: "move", id: sel, dir: "earlier" })} className={`${btn} border-white/20`}>← Earlier</button><button type="button" disabled={busy || dirty} onClick={() => void act({ action: "move", id: sel, dir: "later" })} className={`${btn} border-white/20`}>Later →</button></div>
          <div className="flex flex-col gap-2"><h2 className="m-0 font-head text-[17px] font-bold text-cyan">Pictures</h2>
            <div className="grid grid-cols-[repeat(auto-fill,minmax(150px,1fr))] gap-2.5" onDragOver={(x) => x.preventDefault()} onDrop={(x) => { x.preventDefault(); void upload([...x.dataTransfer.files]); }}>
              {e.images.map((u, i) => <figure key={u} className="relative m-0 aspect-[16/10] overflow-hidden border border-cyan/30 bg-[#10212c]"><img src={u} alt={`Picture ${i + 1} of ${e.title}`} className="h-full w-full object-cover" />
                <figcaption className="absolute inset-x-0 bottom-0 flex items-center gap-1 bg-black/75 px-1.5 text-[12px]">{i === 0 ? <span className="flex-1 text-cyan">Cover</span> : <button type="button" onClick={() => up({ images: [u, ...e.images.filter((x) => x !== u)] })} className="min-h-[34px] flex-1 text-left text-white hover:underline">Make cover</button>}
                  <button type="button" aria-label={`Remove picture ${i + 1}`} onClick={() => up({ images: e.images.filter((x) => x !== u) })} className="min-h-[34px] px-2 text-bad hover:underline">Remove</button></figcaption></figure>)}
              {e.images.length < 6 && <label className="grid aspect-[16/10] cursor-pointer place-items-center border-2 border-dashed border-cyan/50 text-[14px] text-cyan focus-within:outline focus-within:outline-2 focus-within:outline-amber hover:bg-cyan/5">{busy ? "Please wait…" : "＋ Upload or drop"}<input type="file" accept="image/png,image/jpeg,image/webp" multiple disabled={busy} className="sr-only" onChange={(x) => { void upload([...(x.target.files ?? [])]); x.target.value = ""; }} /></label>}
            </div><span className="text-[13px] text-[#aebdcc]">PNG, JPG or WebP, up to 10 MB each. The cover goes in the Discord post when the point is on the Supporters list.</span></div>
          <div className="flex flex-col gap-2"><h2 className="m-0 font-head text-[17px] font-bold text-cyan">What is in it</h2>
            {e.bullets.map((b, i) => <div key={i} className="flex items-center gap-2 border border-white/[.08] bg-[#0e151c] pl-3"><label className="flex min-h-[44px] flex-1 cursor-pointer items-center gap-3 text-[14px] text-white"><input type="checkbox" checked={b.done} onChange={() => up({ bullets: e.bullets.map((x, j) => (j === i ? { ...x, done: !x.done } : x)) })} className="h-5 w-5 accent-[#22e07a]" /><span className="min-w-0 break-words">{b.text}</span></label>
              <button type="button" aria-label={`Remove ${b.text}`} onClick={() => up({ bullets: e.bullets.filter((_, j) => j !== i) })} className="min-h-[44px] px-3 text-[13px] text-dim hover:text-bad">✕</button></div>)}
            {e.bullets.length < 20 && <div className="flex gap-2"><input aria-label="New bullet point" placeholder="Add a bullet point" value={bullet} maxLength={160} onChange={(x) => setBullet(x.target.value)} onKeyDown={(x) => { if (x.key === "Enter") { x.preventDefault(); addBullet(); } }} className={fld} /><button type="button" onClick={addBullet} className={`${btn} border-cyan text-cyan`}>Add</button></div>}</div>
          <label className={lbl}>Linked project, fills progress by itself{cur.pct !== null && e.proj === cur.proj ? ` (${cur.pct}% done)` : ""}<select value={e.proj} onChange={(x) => up({ proj: x.target.value })} className={fld}><option value="">No project</option>
            {cur.proj && !d.projects.some((x) => x.id === cur.proj) && <option value={cur.proj}>{cur.projName}</option>}{d.projects.map((x) => <option key={x.id} value={x.id}>{x.title}</option>)}</select></label>
          <div className="sticky bottom-0 -mx-5 -mb-4 flex flex-wrap items-center gap-2.5 border-t border-cyan/25 bg-panel px-5 py-3">
            <button type="button" disabled={busy || !dirty} onClick={() => void save()} className={`${btn} border-cyan bg-cyan/15 text-cyan`}>Save</button><button type="button" disabled={busy || !dirty} onClick={() => show(cur)} className={`${btn} border-white/20 text-white`}>Undo changes</button>
            <span role="status" className={`text-[13px] ${dirty ? "text-amber" : "text-dim"}`}>{dirty ? "Not saved yet" : cur.updatedBy ? `Saved by ${cur.updatedBy}` : "Saved"}</span><span className="flex-1" />
            {cur.canDelete && <button type="button" disabled={busy} onClick={async () => { if (await askBox(`DELETE THIS POINT?\n\n"${cur.title}" and its pictures go from the roadmap. Posts already in Discord stay.`)) void act({ action: "delete", id: sel, version: ver }, () => d.points.find((p) => p.id !== sel)?.id); }} className={`${btn} border-bad/60 text-bad`}>Delete point</button>}</div>
        </section>
        <section aria-label="Which list is it on" className="flex min-w-0 flex-[2_1_320px] flex-col gap-3 border border-gold/60 bg-[#12100a] px-5 py-4">
          <h2 className="m-0 font-head text-[19px] font-bold text-[#f0d070]">Which list is it on?</h2>
          <fieldset className="m-0 flex flex-col gap-2 border-0 p-0"><legend className="p-0 pb-2 text-[13px] text-[#b9b39f]">New points start on Staff only, so nothing leaks by mistake.</legend>
            {(Object.keys(LIST) as Draft["list"][]).map((k) => { const on = e.list === k, off = k === "sup" && !d.boss && cur.list !== "sup"; return <label key={k} className={`flex gap-3 border px-3 py-2.5 ${off ? "opacity-50" : "cursor-pointer"} ${on ? "border-gold bg-gold/15" : "border-white/15"}`}><input type="radio" name="road-list" checked={on} disabled={off} onChange={() => up({ list: k })} className="mt-0.5 h-5 w-5 shrink-0 accent-[#c9a227]" /><span><b className="block text-[16px] font-normal" style={{ color: LIST[k][1] }}>{LIST[k][0]}</b><span className="text-[13px] text-[#c9c4b4]">{LIST[k][2]}{off ? " Only Commander and Developer can pick this." : ""}</span></span></label>; })}</fieldset>
          {e.list === "surprise" && <div className="flex flex-col gap-3 border-t border-gold/40 pt-3.5">
            <label className={lbl}>Until the reveal, supporters see<select value={e.tease ? "yes" : "no"} onChange={(x) => up({ tease: x.target.value === "yes" })} className={fld}><option value="yes">A CLASSIFIED line, no name or picture</option><option value="no">Nothing at all</option></select></label>
            <label className={lbl}>Reveal date (empty = we reveal it ourselves)<input type="date" value={e.reveal} disabled={!d.boss} onChange={(x) => up({ reveal: x.target.value })} className={fld} style={{ colorScheme: "dark" }} /></label>
            <p className="m-0 text-[12.5px] leading-relaxed text-[#b9b39f]">It moves to Supporters automatically on this date (Pacific time). Nothing is posted: Commander and Developer get an alert to send the update.</p>
            {d.boss && <button type="button" disabled={busy} onClick={async () => { if (await askBox("REVEAL THIS POINT?\n\nIt moves to the Supporters list. They see it when you send the next update.", { go: "REVEAL" })) void save({ list: "sup", reveal: "" }); }} className={`${btn} ${gold}`}>Reveal now</button>}</div>}
          {!d.boss && <p className="m-0 text-[12.5px] text-[#b9b39f]">Only Commander and Developer can show points to supporters and send updates.</p>}
        </section></div>}
      {note}
    </main>
  );
}

/** Discord text → bold / underlined lines. Escapes and hidden characters are removed, as Discord does. */
function Desc({ text }: { text: string }) {
  const un = (s: string) => s.replace(/\\([\\*_~`|>#[\]])/g, "$1").replace(/\u200b/g, "");
  return <div className="flex flex-col">{text.split("\n").map((l, i) => { const u = /^__(.+)__$/.exec(l); return <span key={i} className="min-h-[1.4em] whitespace-pre-wrap break-words">{u ? <u>{un(u[1]!)}</u> : l.split(/((?<!\\)\*\*.+?(?<!\\)\*\*)/).map((s, j) => (/^\*\*.+\*\*$/.test(s) ? <b key={j} className="font-semibold text-white">{un(s.slice(2, -2))}</b> : un(s)))}</span>; })}</div>;
}
function Card({ e, ping }: { e: RoadEmbed; ping?: boolean }) {
  return <div className="bg-[#313338] p-5 text-[15px] leading-[1.45] text-[#dbdee1]" style={{ fontFamily: "'Segoe UI', system-ui, sans-serif" }}><b className="font-semibold text-white">Cortana</b> <span className="rounded-[3px] bg-[#4752c4] px-1 text-[11px] text-white">APP</span>
    {ping && <div className="mt-1 text-[#c9cdfb]">@Office of Naval Intelligence</div>}
    <div className="mt-2 flex flex-col gap-3 rounded border border-l-4 border-[#1e1f22] border-l-gold bg-[#2b2d31] px-4 py-3.5"><b className="text-[17px] font-semibold text-white">{e.title}</b><Desc text={e.description} />{e.image && <img src={e.image} alt="Cover of the first point that has one" className="max-h-[420px] w-full rounded object-contain" />}</div></div>;
}

const ORDER = ["now", "next", "later", "done"];
function SendUpdate(p: { d: RoadData; note: { current: string }; onBack: () => void; onDone: (msg: string, ok: boolean) => void }) {
  const sup = p.d.points.filter((x) => x.list === "sup").sort((a, b) => ORDER.indexOf(a.stage) - ORDER.indexOf(b.stage));
  const [ids, setIds] = useState(() => sup.filter((x) => x.post !== "sent").map((x) => x.id));
  const [message, setMessage] = useState(p.note.current);
  const [o, setO] = useState({ post: true, ping: true, pin: true });
  const [pv, setPv] = useState<{ update?: RoadEmbed | null; pinned?: RoadEmbed | null; hash?: string } | null>(null);
  const [err, setErr] = useState("");
  const [armed, setArmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [again, setAgain] = useState(0);
  const head = useRef<HTMLHeadingElement>(null);
  useEffect(() => head.current?.focus(), []);
  const run = useRef(0);
  const use = ids.filter((i) => sup.some((x) => x.id === i));
  const body = { ids: use, message, ...o }, key = JSON.stringify([body, sup.map((x) => [x.id, x.version, x.pct]), p.d.points.length, again]);
  // The preview comes from the server: it is exactly what Cortana posts.
  useEffect(() => {
    setPv(null); setArmed(false);
    const n = ++run.current;
    const t = setTimeout(async () => {
      const r = await window.cn.hub.roadmapAction({ action: "preview", ...body }).catch(() => ({ error: "No answer from the app" }) as { error?: string; update?: RoadEmbed | null; pinned?: RoadEmbed | null; hash?: string });
      if (n !== run.current) return;
      setErr(r.error ?? ""); setPv(r.error ? null : r);
    }, 350);
    return () => clearTimeout(t);
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  const hidden = { s: p.d.points.filter((x) => x.list === "surprise").length, t: p.d.points.filter((x) => x.list === "staff").length };
  const why = !o.post && !o.pin ? "Pick where to send it" : o.post && !use.length ? "Pick at least one point" : !sup.length ? "No points for supporters yet" : "";
  const send = async () => {
    if (!armed) { setArmed(true); return; }
    setBusy(true);
    const r = await window.cn.hub.roadmapAction({ action: "send", ...body, hash: pv?.hash }).catch(() => ({ error: "No answer from the app. Press Send again: it is never posted twice." }) as { error?: string; msg?: string; warn?: boolean });
    setBusy(false); setArmed(false);
    if (r.error) { setErr(r.error); p.onDone(r.error, false); return; }
    p.note.current = HELLO;
    p.onDone(r.msg ?? "Sent", !r.warn); p.onBack();
  };
  const check = "flex min-h-[44px] cursor-pointer items-center gap-3 text-[14px] text-white";
  const box = "h-[22px] w-[22px] shrink-0 accent-[#00d9ff]";
  return <>
    <button type="button" onClick={p.onBack} className="min-h-[40px] text-[13.5px] text-cyan hover:underline">← Back to roadmap</button>
    <h1 ref={head} tabIndex={-1} className="mb-5 mt-1 outline-none font-head text-[24px] font-bold tracking-[4px] text-cyan">SEND ROADMAP UPDATE</h1>
    <div className="flex flex-wrap items-start gap-6">
      <section aria-label="Update" className="flex min-w-0 flex-[1_1_440px] flex-col gap-5">
        <div className="flex flex-col gap-1.5"><h2 className="m-0 text-[16px] font-normal text-white">Points to include</h2>
          {sup.map((x) => <label key={x.id} className={`${check} border border-white/[.12] bg-panel px-3.5 py-1.5`}><input type="checkbox" className={box} checked={use.includes(x.id)} onChange={() => setIds(use.includes(x.id) ? use.filter((i) => i !== x.id) : [...use, x.id])} /><span className="min-w-0 flex-1 break-words">{x.title}{x.pct !== null && x.stage !== "done" ? `: ${x.pct}% done` : ""}</span><span className="text-[13px] text-dim">{x.post === "sent" ? "Already sent" : x.post === "changed" ? "Changed" : "New"}</span></label>)}
          {!sup.length && <p className="m-0 border border-white/10 bg-panel px-3.5 py-3 text-[14px] text-dim">No points are on the Supporters list yet.</p>}
          {hidden.s + hidden.t > 0 && <p className="m-0 border border-gold/60 bg-[#12100a] px-3.5 py-2.5 text-[13.5px] text-[#f0d070]">{hidden.s + hidden.t} can't be picked: {hidden.s} Surprise, {hidden.t} Staff only. Their names never go in a post.</p>}</div>
        <label className="flex flex-col gap-1.5 text-[16px] text-white">Message<textarea rows={3} maxLength={1500} value={message} disabled={!o.post} onChange={(x) => { p.note.current = x.target.value; setMessage(x.target.value); }} className={fld} /></label>
        <div className="flex flex-col"><h2 className="m-0 mb-1 text-[16px] font-normal text-white">Send to</h2>
          <label className={check}><input type="checkbox" className={box} checked={o.post} onChange={() => setO({ ...o, post: !o.post })} />New post in #patreon-net</label>
          <label className={`${check} border-l-[3px] border-amber bg-amber/10 px-3 ${o.post ? "" : "opacity-50"}`}><input type="checkbox" className={box} disabled={!o.post} checked={o.post && o.ping} onChange={() => setO({ ...o, ping: !o.ping })} />Ping all supporters (@Office of Naval Intelligence)</label>
          <label className={check}><input type="checkbox" className={box} checked={o.pin} onChange={() => setO({ ...o, pin: !o.pin })} />Update the pinned roadmap post</label></div>
        {err && <p role="alert" className="m-0 border-l-[3px] border-bad bg-bad/10 px-3 py-2 text-[13.5px] text-white">⚠ {err} <button type="button" onClick={() => setAgain((x) => x + 1)} className="text-cyan underline">New preview</button></p>}
        <button type="button" disabled={busy || !pv || !!why} onClick={() => void send()} className={`${btn} min-h-[50px] text-[17px] ${gold}`}>{busy ? "Sending…" : why || (!pv ? (err ? "Preview unavailable" : "Making the preview…") : armed ? "Press again to send" : "Send update")}</button>
      </section>
      <section aria-label="Discord preview" className="flex min-w-0 flex-[1_1_440px] flex-col gap-2">
        <h2 className="m-0 text-[16px] font-normal text-white">Discord preview</h2>
        {o.post && pv?.update && <><span className="text-[13px] text-dim">New post</span><Card e={pv.update} ping={o.ping} /></>}
        {o.pin && pv?.pinned && <><span className="mt-2 text-[13px] text-dim">Pinned post, the whole roadmap (no ping)</span><Card e={pv.pinned} /></>}
        {!pv && <p className="m-0 bg-[#313338] p-5 text-[14px] text-[#b5bac1]">{err ? "Preview unavailable" : "Making the preview…"}</p>}
      </section></div></>;
}
