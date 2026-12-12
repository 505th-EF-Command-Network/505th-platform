import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ukTime, tzAbbr } from "../ui";

/**
 * DISCORD → MODLIST (approved mock 12 Dec). Access "set". Same data as the website Modlist page.
 * Tabs: UPDATE (import preset → changes → message + ping → Discord preview → post) · CURRENT LIST · HISTORY.
 * The preset is read here; only mod names + Workshop IDs are sent. "Use last exported preset" reads the newest
 * Arma 3 Launcher export from Downloads / Documents / Desktop (main process).
 */
type Mod = { name: string; id: string };
type Hist = { id: string; presetName: string; atISO: string; byName: string; count: number; added: number; removed: number; first: boolean; jumpUrl: string };
type D = { current: { mods: Mod[]; presetName: string; note: string; updatedAtISO: string; byName: string; jumpUrl: string } | null; history: Hist[]; channelSet: boolean; pingRoleSet: boolean };

const btn = "border px-3 py-1.5 text-[10.5px] font-semibold tracking-[1.5px] disabled:opacity-40";
const pri = `${btn} border-[#9cbf4a] bg-[#9cbf4a] text-black`;
const sec = `${btn} border-white/15 text-white hover:border-cyan`;
const inp = "border border-white/15 bg-[#070a0f] px-2.5 py-1.5 text-[13px] outline-none focus:border-cyan";
const th = "border-b border-white/10 px-2 py-1.5 text-left text-[10px] font-normal tracking-[2px] text-dim";
const td = "border-b border-white/5 px-2 py-1.5 align-middle text-[13px]";
const ws = (id: string) => `https://steamcommunity.com/sharedfiles/filedetails/?id=${encodeURIComponent(id)}`;
const when = (iso: string) => (iso ? `${ukTime(iso, { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" })} ${tzAbbr(iso)}` : "—");

function parsePreset(html: string): { mods: Mod[]; presetName: string } {
  const d = new DOMParser().parseFromString(html, "text/html");
  const presetName = (d.querySelector('meta[name="arma:PresetName"]')?.getAttribute("content") || "505th Modlist").trim().slice(0, 100);
  const mods: Mod[] = [], seen = new Set<string>();
  for (const tr of Array.from(d.querySelectorAll('tr[data-type="ModContainer"]'))) {
    const name = (tr.querySelector('[data-type="DisplayName"]')?.textContent || "").replace(/\s+/g, " ").trim().slice(0, 200);
    const id = ((tr.querySelector('a[href*="filedetails"]')?.getAttribute("href") || "").match(/id=(\d+)/) || [])[1];
    if (name && id && !seen.has(id)) { seen.add(id); mods.push({ name, id }); }
  }
  return { mods, presetName };
}
const escH = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
/** Same clean preset file Cortana attaches in Discord. */
function downloadPreset(name: string, mods: Mod[]) {
  const html = `<?xml version="1.0" encoding="utf-8"?>\n<html>\n  <!--Created by the 505th Hub-->\n  <head>\n    <meta name="arma:Type" content="preset" />\n    <meta name="arma:PresetName" content="${escH(name)}" />\n    <meta name="generator" content="505th Hub" />\n    <title>Arma 3</title>\n  </head>\n  <body>\n    <h1>Arma 3  - Preset <strong>${escH(name)}</strong></h1>\n    <div class="mod-list">\n      <table>\n${mods.map((m) => `        <tr data-type="ModContainer">\n          <td data-type="DisplayName">${escH(m.name)}</td>\n          <td><span class="from-steam">Steam</span></td>\n          <td><a href="${ws(m.id)}" data-type="Link">${ws(m.id)}</a></td>\n        </tr>`).join("\n")}\n      </table>\n    </div>\n  </body>\n</html>\n`;
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([html], { type: "text/html" }));
  a.download = `${name.replace(/[^\w-]+/g, "_").slice(0, 60) || "505th_Modlist"}.html`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}

export function Modlist() {
  const [d, setD] = useState<D | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<"update" | "list" | "history">("update");
  const [next, setNext] = useState<{ mods: Mod[]; presetName: string; file: string } | null>(null);
  const [note, setNote] = useState("");
  const [ping, setPing] = useState(true);
  const [q, setQ] = useState("");
  const [busy, setBusy] = useState(false);
  const [over, setOver] = useState(false);
  const [toast, setToast] = useState<[string, boolean] | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const load = useCallback(async () => {
    try { const r = await window.cn.hub.modlist(); if (!r || "error" in r) return setError(String((r as { error?: string } | null)?.error ?? "No answer")); setD(r as unknown as D); setError(null); }
    catch { setError("This page needs an app restart"); }
  }, []);
  useEffect(() => { void load(); }, [load]);
  useEffect(() => { const t = setInterval(() => { if (!document.hidden && document.documentElement.dataset.page === "panel-modlist") void load(); }, 30000); return () => clearInterval(t); }, [load]);
  useEffect(() => { if (!toast) return; const t = setTimeout(() => setToast(null), 4500); return () => clearTimeout(t); }, [toast]);

  const useHtml = (html: string, file: string) => {
    const p = parsePreset(html);
    if (!p.mods.length) return setToast(["NO MODS FOUND — IS THIS AN ARMA 3 LAUNCHER PRESET?", false]);
    setNext({ ...p, file }); setTab("update");
  };
  const readFile = async (f?: File | null) => {
    if (!f) return;
    if (!/\.html?$/i.test(f.name) || f.size > 2_000_000) return setToast(["PICK THE ARMA 3 LAUNCHER PRESET (.HTML, UNDER 2 MB)", false]);
    useHtml(await f.text(), f.name);
  };
  const latest = async () => {
    const r = await window.cn.hub.modlistLatest();
    if (!r || r.error || !r.html) return setToast([(r?.error ?? "Couldn't read the file.").toUpperCase(), false]);
    useHtml(r.html, `${r.name}${r.atISO ? ` · saved ${when(r.atISO)}` : ""}`);
  };

  const cur = d?.current ?? null;
  const diff = useMemo(() => {
    if (!next || !cur) return null;
    const a = new Set(cur.mods.map((m) => m.id)), b = new Set(next.mods.map((m) => m.id));
    return { added: next.mods.filter((m) => !a.has(m.id)), removed: cur.mods.filter((m) => !b.has(m.id)) };
  }, [next, cur]);

  if (error && !d) return <main className="grid flex-1 place-items-center text-[13px] text-bad">⚠ {error}</main>;
  if (!d) return <main className="grid flex-1 place-items-center text-[12px] tracking-[2px] text-dim">LOADING…</main>;

  const post = async () => {
    if (!next) return;
    if (!window.confirm(`Post ${next.mods.length} mods?${diff ? `\n\n🆕 ${diff.added.length} added · 🗑 ${diff.removed.length} removed.` : ""}\nCortana posts it in the Aux Mod channel${ping && d.pingRoleSet ? " and pings @Aux Mod Updates" : ""}.`)) return;
    setBusy(true);
    const r = await window.cn.hub.modlistAction({ mods: next.mods, presetName: next.presetName, note: note.trim(), ping: ping && d.pingRoleSet });
    setBusy(false);
    if (r.error) return setToast([r.error.toUpperCase(), false]);
    setToast([r.queued ? "◷ CORTANA IS OFFLINE — IT POSTS WHEN IT'S BACK" : "✓ MODLIST POSTED", !r.queued]);
    setNext(null); setNote(""); void load();
  };
  const dlHistory = async (h: Hist) => {
    const r = await window.cn.hub.modlistHistory(h.id);
    if (r.error || !r.mods) return setToast([(r.error ?? "Not found").toUpperCase(), false]);
    downloadPreset(r.presetName || h.presetName, r.mods);
  };

  const stat = (l: string, v: string, c = "#fff", small = false) => <div className="border border-white/10 bg-[#070a0f] px-3 py-2"><b className={`block ${small ? "pt-1 text-[16px]" : "text-[24px]"}`} style={{ color: c }}>{v}</b><small className="text-[10px] tracking-[1.5px] text-dim">{l}</small></div>;
  const tb = (k: typeof tab, l: string) => <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => setTab(k)}
    className={`border px-4 py-1.5 text-[11px] font-semibold tracking-[2px] ${tab === k ? "border-[#9cbf4a] text-white shadow-[inset_0_-2px_0_#9cbf4a]" : "border-white/10 text-dim hover:text-white"}`}>{l}</button>;
  const list = cur?.mods ?? [];
  const shown = list.filter((m) => !q || m.name.toLowerCase().includes(q.toLowerCase()) || m.id.includes(q));
  const added = new Set(diff?.added.map((m) => m.id));

  return (
    <main className="min-w-0 flex-1 overflow-auto px-6 py-5" aria-label="Modlist">
      <h1 className="m-0 font-head text-[24px] font-bold tracking-[4px] text-cyan">📦 MODLIST</h1>
      <p className="m-0 mt-0.5 text-[11px] tracking-[1.5px] text-dim">ARMA 3 LAUNCHER PRESET · IMPORT, CHECK CHANGES, CORTANA POSTS IT · SAME DATA AS THE WEBSITE</p>
      <div role="tablist" className="mb-3 mt-4 flex gap-1.5">{tb("update", "UPDATE")}{tb("list", `CURRENT LIST (${list.length})`)}{tb("history", "HISTORY")}</div>
      <div className="mb-4 grid grid-cols-2 gap-2.5 lg:grid-cols-4">
        {stat("MODS NOW", String(list.length))}{stat("ADDED", diff ? `+${diff.added.length}` : "—", "#22e07a")}{stat("REMOVED", diff ? `−${diff.removed.length}` : "—", "#ff4d4d")}
        {stat(cur?.byName ? `LAST POSTED · ${cur.byName}` : "LAST POSTED", cur?.updatedAtISO ? when(cur.updatedAtISO) : "NEVER", "#fff", true)}</div>

      {tab === "update" && <div className="grid gap-4 xl:grid-cols-[1.25fr_1fr]">
        <section className="border border-cyan/15 bg-panel p-4">
          <h3 className="m-0 mb-2.5 text-[10px] tracking-[3px] text-[#9cbf4a]">IMPORT PRESET</h3>
          <div role="button" tabIndex={0} onClick={() => fileRef.current?.click()} onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); fileRef.current?.click(); } }}
            onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)} onDrop={(e) => { e.preventDefault(); setOver(false); void readFile(e.dataTransfer.files[0]); }}
            className={`cursor-pointer border border-dashed p-5 text-center text-[13px] text-[#b9c6b0] ${over ? "border-cyan bg-cyan/5" : "border-[#9cbf4a]/60"}`}>
            ⬇ Drag the Arma 3 Launcher preset (.html) here, or click to pick a file
            <small className="mt-1 block text-[11px] text-dim">Arma 3 Launcher → Mods → Preset → … → Export to file · read here, only mod names + Workshop IDs are sent</small></div>
          <input ref={fileRef} type="file" accept=".html,.htm,text/html" hidden onChange={(e) => { void readFile(e.target.files?.[0]); e.target.value = ""; }} />
          <div className="mt-2 flex items-center gap-2"><button type="button" className={sec} onClick={() => void latest()}>⟳ USE LAST EXPORTED PRESET</button><small className="text-[11px] text-dim">newest preset in Downloads, Documents or Desktop</small></div>
          {next && <p className="mb-0 mt-3 text-[12.5px] text-ok">✓ <b className="text-white">{next.file}</b> · {next.mods.length} mods · “{next.presetName}” <button type="button" className="ml-2 text-[11px] text-dim underline" onClick={() => setNext(null)}>clear</button></p>}
          {next && <>
            <h3 className="m-0 mb-2 mt-4 text-[10px] tracking-[3px] text-[#9cbf4a]">CHANGES</h3>
            {!cur ? <p className="m-0 text-[12px] text-dim">First modlist — nothing to compare with yet.</p>
              : !diff!.added.length && !diff!.removed.length ? <p className="m-0 text-[12px] text-dim">No changes — same mods as the last list.</p>
              : <table className="w-full border-collapse"><tbody>
                {diff!.added.map((m) => <tr key={"a" + m.id}><td className={`${td} w-[92px]`}><span className="border border-ok/40 px-1.5 text-[10px] font-semibold text-ok">ADDED</span></td><td className={td}>{m.name}</td><td className={`${td} text-right`}><a href={ws(m.id)} target="_blank" rel="noreferrer" className="text-cyan">open ↗</a></td></tr>)}
                {diff!.removed.map((m) => <tr key={"r" + m.id}><td className={`${td} w-[92px]`}><span className="border border-bad/40 px-1.5 text-[10px] font-semibold text-bad">REMOVED</span></td><td className={td}>{m.name}</td><td className={`${td} text-right`}><a href={ws(m.id)} target="_blank" rel="noreferrer" className="text-cyan">open ↗</a></td></tr>)}
              </tbody></table>}
          </>}
        </section>
        <section className="border border-cyan/15 bg-panel p-4">
          <h3 className="m-0 mb-2.5 text-[10px] tracking-[3px] text-[#9cbf4a]">POST TO DISCORD</h3>
          <label htmlFor="mlNote" className="text-[10px] tracking-[2px] text-dim">EXTRA MESSAGE (OPTIONAL)</label>
          <textarea id="mlNote" rows={3} maxLength={1500} value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. New desert map for Friday's op — update before 20:00 PST." className={`${inp} mt-1 w-full`} />
          <div className="flex items-center"><label className="flex flex-1 cursor-pointer items-center gap-2 text-[13px]"><input type="checkbox" checked={ping && d.pingRoleSet} disabled={!d.pingRoleSet} onChange={(e) => setPing(e.target.checked)} /> Ping @Aux Mod Updates</label>
            <small className="text-[11px] text-dim">{note.length} / 1500</small></div>
          {!d.pingRoleSet && <p className="mb-0 mt-1 text-[11px] text-dim">No ping role set — Cortana Setup → Aux Mod Updates.</p>}
          <div className="mt-3 rounded-md border-l-4 border-[#9cbf4a] bg-[#2b2d31] p-3 text-[13.5px] text-[#dbdee1]">
            {ping && d.pingRoleSet && <div className="mb-1 text-[#c9cdfb]">@Aux Mod Updates</div>}
            <b className="text-white">📦 {next?.presetName ?? cur?.presetName ?? "505th Modlist"} · {next?.mods.length ?? list.length} mods</b>
            {note.trim() && <p className="my-1.5 whitespace-pre-wrap">{note.trim()}</p>}
            {diff && <div className="mt-1.5 text-[12.5px]"><span className="text-ok">🆕 Added ({diff.added.length})</span> · <span className="text-bad">🗑 Removed ({diff.removed.length})</span>
              <div className="mt-1 text-[12px] text-[#b5bac1]">{[...diff.added.slice(0, 4).map((m) => "🆕 " + m.name), ...diff.removed.slice(0, 3).map((m) => "🗑 " + m.name)].join(" · ")}{diff.added.length + diff.removed.length > 7 ? " · …" : ""}</div></div>}
            <div className="mt-2 inline-block rounded bg-[#1e1f22] px-2.5 py-1.5 text-[12.5px]">📄 {(next?.presetName ?? "505th_Modlist").replace(/[^\w-]+/g, "_")}.html</div>
            <div className="mt-1 text-[11px] text-[#949ba4]">+ full mod list with Workshop links</div></div>
          <div className="mt-3 flex items-center gap-2"><span className="flex-1 text-[11px] text-dim">{d.channelSet ? "→ Aux Mod channel (Cortana Setup)" : "⚠ No Aux Mod channel set — Cortana Setup"}</span>
            {next && <button type="button" className={sec} onClick={() => { setNext(null); setNote(""); }}>CANCEL</button>}
            <button type="button" className={pri} disabled={!next || busy || !d.channelSet} onClick={() => void post()}>{busy ? "POSTING…" : next ? `⇪ POST ${next.mods.length} MODS` : "IMPORT A PRESET FIRST"}</button></div>
        </section></div>}

      {tab === "list" && <section className="border border-cyan/15 bg-panel p-4">
        <div className="mb-2.5 flex items-center gap-2"><h3 className="m-0 flex-1 text-[10px] tracking-[3px] text-[#9cbf4a]">CURRENT LIST{cur?.presetName ? ` · ${cur.presetName.toUpperCase()}` : ""}</h3>
          <input aria-label="Search mods" placeholder="Search mods or Workshop ID…" value={q} onChange={(e) => setQ(e.target.value)} className={`${inp} w-[260px]`} />
          {cur?.jumpUrl && <a href={cur.jumpUrl} target="_blank" rel="noreferrer" className={sec}>OPEN IN DISCORD ↗</a>}
          <button type="button" className={sec} disabled={!list.length} onClick={() => cur && downloadPreset(cur.presetName, cur.mods)}>↓ DOWNLOAD PRESET</button></div>
        {!list.length ? <p className="m-0 py-4 text-center text-[12px] text-dim">Nothing posted yet.</p> :
        <table className="w-full border-collapse"><thead><tr><th className={th}>#</th><th className={th}>MOD</th><th className={th}>WORKSHOP ID</th><th className={th} /></tr></thead><tbody>
          {shown.map((m) => <tr key={m.id}><td className={`${td} w-[50px] font-mono text-[11px] text-dim`}>{list.indexOf(m) + 1}</td><td className={`${td} ${added.has(m.id) ? "text-ok" : ""}`}>{m.name}</td>
            <td className={`${td} font-mono text-[11.5px] text-dim`}>{m.id}</td><td className={`${td} text-right`}><a href={ws(m.id)} target="_blank" rel="noreferrer" className="text-cyan">open ↗</a></td></tr>)}</tbody></table>}
      </section>}

      {tab === "history" && <section className="border border-cyan/15 bg-panel p-4">
        <h3 className="m-0 mb-2.5 text-[10px] tracking-[3px] text-[#9cbf4a]">HISTORY · LAST 30 POSTS</h3>
        {!d.history.length ? <p className="m-0 py-4 text-center text-[12px] text-dim">No history yet — it starts with the next post.</p> :
        <table className="w-full border-collapse"><thead><tr><th className={th}>POSTED</th><th className={th}>BY</th><th className={th}>PRESET</th><th className={th}>MODS</th><th className={th} /></tr></thead><tbody>
          {d.history.map((h) => <tr key={h.id}><td className={`${td} font-mono text-[11.5px]`}>{when(h.atISO)}</td><td className={td}>{h.byName}</td><td className={td}>{h.presetName}</td>
            <td className={td}>{h.count} · {h.first ? "first list" : <><span className="text-ok">+{h.added}</span> <span className="text-bad">−{h.removed}</span></>}</td>
            <td className={`${td} whitespace-nowrap text-right`}>{h.jumpUrl && <a href={h.jumpUrl} target="_blank" rel="noreferrer" className="mr-3 text-[11px] text-cyan">Discord ↗</a>}<button type="button" className={sec} onClick={() => void dlHistory(h)}>↓ FILE</button></td></tr>)}</tbody></table>}
      </section>}

      {toast && <div role="status" className={`fixed bottom-5 right-5 z-50 border bg-panel px-4 py-2.5 text-[12px] tracking-[1px] ${toast[1] ? "border-ok text-ok" : "border-bad text-bad"}`}>{toast[0]}</div>}
    </main>
  );
}
