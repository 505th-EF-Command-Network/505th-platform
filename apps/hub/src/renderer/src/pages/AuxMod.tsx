import { useCallback, useEffect, useState } from "react";
import { MAX_FIELD, MAX_POST, MAX_VERSION, SECTIONS, cleanForm, cleanVersion, countsOf, emptyForm, lengthOf, problem, sectionsOf, type AuxForm } from "../../../../../website/lib/auxmod/post-core";
import logo from "../../../../assets/logo.png";
import { askBox } from "../components/Confirm";
import { tzAbbr, ukTime } from "../ui";

/**
 * CORTANA COMMAND → AUX MOD UPDATE (approved mock 2026-12-23). Access "bot" (Developer / Commander). Same data as the website page.
 * Write the changes → live preview → Cortana posts the card in #mod-updates (no ping) and a short notice in #announcements (ping, 24 h).
 * HISTORY → Edit post changes the same Discord message and never pings.
 */
type Post = AuxForm & { id: string; seen: string; atISO: string; byName: string; editedByName: string; jumpUrl: string };
type Place = { id: string; name: string; ok: boolean };
type D = { channel: Place; role: { id: string; name: string } | null; announce: Place | null; posts: Post[] };

const btn = "min-h-[36px] border px-3 py-1.5 text-[12px] font-semibold tracking-[1.5px] disabled:opacity-40";
const pri = `${btn} border-[#9cbf4a] bg-[#9cbf4a] text-black`;
const sec = `${btn} border-white/25 text-white hover:border-cyan`;
const inp = "mt-1 block w-full border border-white/15 bg-[#070a0f] px-2.5 py-2 text-[14px] text-white outline-none focus:border-cyan";
const box = "border border-cyan/15 bg-panel p-4";
const head = "m-0 text-[12px] font-normal tracking-[3px] text-[#9cbf4a]";
const mention = "rounded-[3px] bg-[#5865f2]/30 px-[3px] text-[#c9cdfb]";
const COLOR: Record<string, string> = { added: "#22e07a", changed: "#00d9ff", fixed: "#f59e0b", removed: "#ff7070" };
const when = (iso: string) => (iso ? `${ukTime(iso, { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" })} ${tzAbbr(iso)}` : "—");
const hash = (p: { name: string } | null | undefined, other: string) => `# ${p?.name || other}`;

export function AuxMod() {
  const [d, setD] = useState<D | null>(null);
  const [error, setError] = useState("");
  const [f, setF] = useState<AuxForm>(emptyForm);
  const [edit, setEdit] = useState<{ post: Post; draft: AuxForm } | null>(null);
  const [notice, setNotice] = useState(true);
  const [ping, setPing] = useState(true);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<[string, "ok" | "warn" | "bad"] | null>(null);

  const load = useCallback(async () => {
    try {
      const r = await window.cn.hub.auxmod();
      if (!r || "error" in r) return setError(String((r as { error?: string } | null)?.error ?? "No answer"));
      setD(r as unknown as D); setError("");
    } catch { setError("This page needs an app restart"); }
  }, []);
  useEffect(() => { void load(); }, [load]);
  useEffect(() => {
    let t: ReturnType<typeof setTimeout> | undefined;
    const off = window.cn.net.onTopic((x) => { if (["auxmod_posts", "settings", "discord_channels", "discord_roles"].includes(x)) { clearTimeout(t); t = setTimeout(() => void load(), 600); } });
    return () => { off(); clearTimeout(t); };
  }, [load]);

  if (!d) return <main className={`grid flex-1 place-items-center text-[13px] ${error ? "text-bad" : "tracking-[2px] text-dim"}`}>{error ? `⚠ ${error}` : "LOADING…"}</main>;

  const canNotice = !!d.announce?.ok, notices = !edit && notice && canNotice, pings = notices && ping && !!d.role;
  const v = cleanVersion(f.version), role = d.role ? `@${d.role.name || "Mod Updates"}` : "No ping", chan = hash(d.channel, "mod-updates"), ann = hash(d.announce, "announcements");
  const why = !d.channel.ok ? `Cortana can't post in ${chan}` : problem(cleanForm(f));
  const total = lengthOf(cleanForm(f));
  const set = (k: keyof AuxForm, x: string) => { setF((o) => ({ ...o, [k]: x })); setMsg(null); };

  const openEdit = (p: Post) => { setEdit({ post: p, draft: edit?.draft ?? f }); setF({ version: p.version, added: p.added, changed: p.changed, fixed: p.fixed, removed: p.removed }); setMsg(null); setTimeout(() => document.getElementById("amV")?.focus(), 0); };
  const closeEdit = () => { if (edit) setF(edit.draft); setEdit(null); };
  const go = async () => {
    const ok = await askBox(edit ? `SAVE THIS EDIT?\n\nCortana changes the card in ${chan}. Nobody is pinged.`
      : `POST V ${v}?\n\nCortana posts the card in ${chan}.${notices ? ` A short notice goes in ${ann}${pings ? ` and pings everyone with the ${role} role.` : ", without a ping."}` : " Nobody is pinged."}`,
      { tone: pings ? "warn" : "info", go: edit ? "SAVE EDIT" : pings ? "POST + PING" : "POST" });
    if (!ok) return;
    setBusy(true); setMsg(null);
    const r = await window.cn.hub.auxmodAction(edit ? { action: "edit", id: edit.post.id, seen: edit.post.seen, form: f } : { action: "post", form: f, notice: notices, ping: pings }).catch((e: Error) => ({ error: e.message }) as { error: string });
    setBusy(false);
    if ("error" in r && r.error) return setMsg([r.error, "bad"]); // your text stays
    const a = r as { msg?: string; warn?: boolean; waiting?: boolean };
    setMsg([a.msg ?? "Done", a.warn ? "warn" : "ok"]);
    if (!a.waiting) { if (edit) closeEdit(); else setF(emptyForm()); }
    void load();
  };

  const place = (l: string, b: string, s: string, c = "#fff") => <div className="border border-white/10 bg-[#070a0f] px-3.5 py-2.5"><small className="text-[11px] tracking-[2px] text-dim">{l}</small><b className="block text-[17px] font-normal" style={{ color: c }}>{b}</b><small className="text-[12px] text-dim">{s}</small></div>;
  return (
    <main className="min-w-0 flex-1 overflow-auto px-6 py-5" aria-label="Aux Mod Update">
      <h1 className="m-0 font-head text-[24px] font-bold tracking-[4px] text-cyan">🔧 AUX MOD UPDATE</h1>
      <p className="m-0 mt-0.5 text-[12px] tracking-[1px] text-dim">WRITE THE CHANGES, CHECK THE PREVIEW, CORTANA POSTS IT · SAME DATA AS THE WEBSITE</p>
      <div className="mb-4 mt-4 grid gap-2.5 lg:grid-cols-3">
        {place("POSTS IN", chan, d.channel.ok ? d.channel.id : "Cortana can't post there", d.channel.ok ? "#fff" : "#ff7070")}
        {place(`PINGS IN ${ann}`, role, d.role?.id ?? "Off in Cortana Setup", "#c9cdfb")}
        {place("CHANGE THESE IN", "Cortana Setup Wizard", "Aux Mod Updates + Announcements")}</div>

      <div className="grid items-start gap-4 xl:grid-cols-[1.2fr_1fr]">
        <section className={`${box} flex flex-col gap-3`}>
          <h2 className={head}>{edit ? `EDIT POST · V ${edit.post.version}` : "NEW UPDATE"}</h2>
          <div><label htmlFor="amV" className="text-[12px] tracking-[1.5px] text-dim">VERSION</label>
            <input id="amV" value={f.version} maxLength={MAX_VERSION} disabled={busy} onChange={(e) => set("version", e.target.value)} placeholder="2.26.0.0" className={inp} /></div>
          {SECTIONS.map(([k, name]) => <div key={k}>
            <div className="flex items-baseline"><label htmlFor={`am-${k}`} className="flex-1 text-[12px] tracking-[1.5px]" style={{ color: COLOR[k] }}>{name.toUpperCase()}</label><small className="text-[12px] text-dim">{f[k].length} / {MAX_FIELD}</small></div>
            <textarea id={`am-${k}`} rows={4} maxLength={MAX_FIELD} disabled={busy} value={f[k]} onChange={(e) => set(k, e.target.value)} placeholder="One change per line" className={`${inp} resize-y leading-[1.45]`} /></div>)}
          <div className="flex border-t border-white/10 pt-2.5 text-[12px] text-dim"><span className="flex-1">WHOLE POST</span><span className={total > MAX_POST ? "text-bad" : ""}>{total} / {MAX_POST}</span></div>
        </section>

        <div className="flex min-w-0 flex-col gap-4">
          <section className={`${box} flex flex-col gap-3`}>
            <h2 className={head}>DISCORD PREVIEW</h2>
            <Card f={f} label={`${chan} · no ping`} />
            {notices && <div className="rounded-md bg-[#313338] p-3.5 font-[Segoe_UI,system-ui,sans-serif] text-[14px] leading-[1.4] text-[#dbdee1]">
              <small className="mb-1.5 block text-[12px] text-[#b5bac1]">{ann} · {pings ? "with ping" : "no ping"}</small>
              <b className="block text-[18px] text-white">Aux Mod Update V {v || "…"}</b>
              <div className="mt-1">{pings ? <><span className={mention}>{role}</span> check</> : "Check"} <span className={mention}>{chan}</span> for full details.</div></div>}
            {!edit && <>
              <label className="flex min-h-[28px] items-center gap-2 text-[13px]"><input type="checkbox" checked={notices} disabled={busy || !canNotice} onChange={(e) => setNotice(e.target.checked)} className="h-[17px] w-[17px] accent-[#9cbf4a]" /> Notice in {ann} (deleted after 24 h)</label>
              <label className="flex min-h-[28px] items-center gap-2 text-[13px]"><input type="checkbox" checked={pings} disabled={busy || !notices || !d.role} onChange={(e) => setPing(e.target.checked)} className="h-[17px] w-[17px] accent-[#9cbf4a]" /> {d.role ? `Ping ${role} in the notice` : "Ping (no ping role in the Cortana Setup Wizard)"}</label>
              {!canNotice && <p className="m-0 text-[12px] text-amber">⚠ {d.announce ? `Cortana can't post in ${ann}.` : "No announcements channel set in the Cortana Setup Wizard."}</p>}</>}
            <div className="flex flex-wrap items-center justify-end gap-2.5">
              <span role="status" className={`min-w-[140px] flex-1 text-[13px] ${msg ? { ok: "text-ok", warn: "text-amber", bad: "text-bad" }[msg[1]] : "text-amber"}`}>{busy ? "Cortana is working…" : msg ? `${msg[1] === "ok" ? "✓" : "⚠"} ${msg[0]}` : why}</span>
              {edit && <button type="button" className={sec} disabled={busy} onClick={closeEdit}>CANCEL</button>}
              <button type="button" className={pri} disabled={busy || !!why} onClick={() => void go()}>{busy ? "WAIT…" : edit ? "SAVE EDIT" : pings ? "POST + PING" : "POST"}</button></div>
          </section>

          <section className={`${box} flex flex-col gap-2.5`}>
            <h2 className={head}>HISTORY</h2>
            {!d.posts.length && <p className="m-0 text-[13px] text-dim">No posts yet. Older posts from before this page can't be edited here.</p>}
            {d.posts.map((p) => <div key={p.id} className="flex flex-wrap items-center gap-2.5 border-t border-white/10 pt-2.5">
              <div className="min-w-[150px] flex-1"><b className="font-normal text-white">V {p.version}</b><small className="block text-[12px] text-dim">{when(p.atISO)} · {p.byName}{p.editedByName ? ` · edited by ${p.editedByName}` : ""}</small></div>
              {p.jumpUrl && <a href={p.jumpUrl} target="_blank" rel="noreferrer" className="text-[12px] text-cyan">Discord ↗</a>}
              <button type="button" className={`${btn} border-cyan/40 text-cyan hover:border-cyan`} disabled={busy} aria-pressed={edit?.post.id === p.id} onClick={() => openEdit(p)}>✎ EDIT POST</button></div>)}
            {d.posts.length > 0 && <small className="text-[12px] text-dim">Edit changes the same Discord message. It never pings.</small>}
          </section>
        </div>
      </div>
    </main>
  );
}

/** What the card looks like in Discord. */
function Card({ f, label }: { f: AuxForm; label: string }) {
  const line = "mt-2.5 border-t border-[#4a4d55] pt-2.5";
  return (
    <div className="rounded-md bg-[#313338] p-3.5 font-[Segoe_UI,system-ui,sans-serif] text-[14px] leading-[1.4] text-[#dbdee1]">
      <small className="mb-1.5 block text-[12px] text-[#b5bac1]">{label}</small>
      <div className="rounded-lg border border-l-4 border-[#3f4147] bg-[#2b2d31] px-3.5 py-3" style={{ borderLeftColor: "#00d9ff" }}>
        <div className="flex items-center gap-3 rounded-md border border-cyan/35 bg-[#071019] px-3.5 py-2"><img src={logo} alt="505th logo" className="h-[58px] w-[58px]" />
          <div className="font-head font-bold"><div className="text-[12px] tracking-[2px] text-gold">505TH EXPEDITIONARY FORCE</div><div className="text-[25px] leading-[1.1] tracking-[2px] text-[#00d9ff]">AUX MOD UPDATE</div></div></div>
        <b className="mt-2.5 block text-[20px] text-white">Version {cleanVersion(f.version) || "…"}</b>
        <div className="text-[13px] text-[#b5bac1]">{countsOf(f) || "No changes yet"}</div>
        {sectionsOf(f).map((s) => <div key={s.key} className={line}><b className="text-[15px] text-white">{s.name}</b><ul className="m-0 mt-0.5 list-disc pl-5 [overflow-wrap:anywhere]">{s.lines.map((l, i) => <li key={i}>{l}</li>)}</ul></div>)}
        <div className={`${line} flex items-center gap-[7px] text-[12px] text-[#b5bac1]`}><img src={logo} alt="" className="h-[18px] w-[18px]" />505th Mod Team • date and time</div>
      </div>
    </div>
  );
}
