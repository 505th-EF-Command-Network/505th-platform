import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { ukTime } from "../ui";
import { FileWindow } from "./Personnel";

/**
 * COMMAND CENTRE → SETTINGS (approved mocks 1 Dec). Access "set". One API: /api/hub/discord-setup.
 * SetupWizard · DiscordSync · DiscordConnections (invite link + webhooks) · RoleMap.
 */
type Ch = { id: string; name: string; parent: string; botCanSend: boolean };
type Role = { id: string; name: string; color: string; botCanAssign: boolean; members: number };
type Change = { kind: string; what: string; text: string; id: string };
type D = {
  bot: { online: boolean; botTag: string; guildName: string; memberCount: number | null; missingPerms: string[] };
  channels: Ch[]; roles: Role[];
  keyChannels: { path: string; label: string; needed: boolean; channelId: string }[];
  setupDoneISO: string; setupStep: number; autoSync: boolean;
  sync: { atISO: string; by: string; counts: { channels?: number; roles?: number; members?: number }; changes: Change[]; changesAtISO: string; history: { atISO: string; by: string; changes: number }[] };
  staff: Record<string, string[]>; staffCounts: Record<string, number>;
  ranks: { key: string; roleId: string; count: number }[]; units: { key: string; roleId: string; count: number }[];
  connections: { uid: string; name: string; platoon: string; discordName: string; status: "ok" | "never" | "left" | "none"; leftISO: string; lastSignInISO: string }[];
  goneRoles: string[]; invite: string; hooks: { key: string; label: string; desc: string; set: boolean; last4: string }[];
};
type Tone = "ok" | "wa" | "er" | "in" | "mu";
const STAFF_L: Record<string, string> = { commander: "Commander", officer: "Officer", developer: "Developer", staff_nco: "Staff NCO", nco: "NCO", recruiter: "Recruiter" };
const btn = "border px-3 py-1.5 text-[10.5px] font-semibold tracking-[1.5px] disabled:opacity-40";
const pri = `${btn} border-[#9cbf4a] bg-[#9cbf4a] text-black`;
const sec = `${btn} border-white/15 text-white hover:border-cyan`;
const inp = "border border-white/15 bg-[#070a0f] px-2.5 py-1.5 text-[12.5px] outline-none focus:border-cyan";
const tag = (c: Tone, t: string) => {
  const k = { ok: "text-ok border-ok/40", wa: "text-[#f59e0b] border-[#f59e0b]/40", er: "text-bad border-bad/40", in: "text-cyan border-cyan/40", mu: "text-dim border-white/15" }[c];
  return <span className={`inline-block whitespace-nowrap border px-1.5 text-[10px] font-semibold tracking-[1px] ${k}`}>{t}</span>;
};
const ago = (iso: string) => { if (!iso) return "never"; const m = Math.round((Date.now() - Date.parse(iso)) / 60000); return m < 1 ? "just now" : m < 60 ? `${m} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} d ago`; };

function useSetup(page: string) {
  const [d, setD] = useState<D | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<[string, boolean] | null>(null);
  const [busy, setBusy] = useState(false);
  const load = useCallback(async () => {
    try { const r = await window.cn.hub.discordSetup(); if (!r || "error" in r) return setError(String((r as { error?: string } | null)?.error ?? "No answer")); setD(r as unknown as D); setError(null); }
    catch { setError("This page needs an app restart"); }
  }, []);
  useEffect(() => { void load(); }, [load]);
  useEffect(() => { const t = setInterval(() => { if (!document.hidden && document.documentElement.dataset.page === page) void load(); }, 30000); return () => clearInterval(t); }, [load, page]);
  useEffect(() => { if (!toast) return; const t = setTimeout(() => setToast(null), 4000); return () => clearTimeout(t); }, [toast]);
  const act = async (body: Record<string, unknown>, ok?: string) => {
    setBusy(true); const r = await window.cn.hub.discordSetupAction(body); setBusy(false);
    if (r.error) setToast([r.error.toUpperCase(), false]); else { if (ok) setToast([ok, true]); await load(); }
    return !r.error;
  };
  return { d, error, toast, busy, act };
}
type S = ReturnType<typeof useSetup>;
function Shell({ title, sub, s, children }: { title: string; sub: string; s: S; children: (d: D) => ReactNode }) {
  if (s.error && !s.d) return <main className="grid flex-1 place-items-center text-[13px] text-bad">⚠ {s.error}</main>;
  if (!s.d) return <main className="grid flex-1 place-items-center text-[12px] tracking-[2px] text-dim">LOADING…</main>;
  return (
    <main className="min-w-0 flex-1 overflow-auto px-6 py-5" aria-label={title}>
      <h1 className="m-0 font-head text-[24px] font-bold tracking-[4px] text-cyan">{title.toUpperCase()}</h1>
      <p className="m-0 mt-0.5 text-[11px] tracking-[1.5px] text-dim">{sub}</p>
      <div className="mt-4">{children(s.d)}</div>
      {s.toast && <div role="status" className={`fixed bottom-5 right-5 z-50 border bg-panel px-4 py-2.5 text-[12px] tracking-[1px] ${s.toast[1] ? "border-ok text-ok" : "border-bad text-bad"}`}>{s.toast[0]}</div>}
    </main>
  );
}
const Card = ({ h, right, children }: { h?: ReactNode; right?: ReactNode; children: ReactNode }) => (
  <section className="mb-4 border border-cyan/15 bg-panel p-4">
    {(h || right) && <div className="mb-2.5 flex flex-wrap items-center gap-3"><h3 className="m-0 flex-1 text-[10px] tracking-[3px] text-[#9cbf4a]">{h}</h3>{right}</div>}{children}</section>
);
const Stat = ({ l, v, c = "#fff" }: { l: string; v: string; c?: string }) => (
  <div className="border border-white/10 bg-[#070a0f] px-3 py-2"><b className="block truncate text-[22px]" style={{ color: c }}>{v}</b><small className="text-[10px] tracking-[1.5px] text-dim">{l}</small></div>
);
const Warn = ({ children }: { children: ReactNode }) => <div className="mb-4 border-l-[3px] border-[#f59e0b] bg-[#f59e0b]/10 px-3 py-2 text-[12.5px]">⚠ {children}</div>;
const th = "border-b border-white/10 px-2 py-1.5 text-left text-[10px] font-normal tracking-[2px] text-dim";
const td = "border-b border-white/5 px-2 py-2 align-middle text-[12.5px]";
function ChanSelect({ d, value, onChange, label }: { d: D; value: string; onChange: (v: string) => void; label: string }) {
  const groups = useMemo(() => { const m = new Map<string, Ch[]>(); for (const c of d.channels) { const g = c.parent || "No category"; m.set(g, [...(m.get(g) ?? []), c]); } return [...m]; }, [d.channels]);
  return <select aria-label={label} value={value} onChange={(e) => onChange(e.target.value)} className={`${inp} w-full`}>
    <option value="">— not set —</option>{groups.map(([g, cs]) => <optgroup key={g} label={g}>{cs.map((c) => <option key={c.id} value={c.id}>#{c.name}{c.botCanSend ? "" : "  (Cortana can't post)"}</option>)}</optgroup>)}
    {value && !d.channels.some((c) => c.id === value) && <option value={value}>— deleted channel —</option>}</select>;
}
function RoleSelect({ d, value, onChange, label }: { d: D; value: string; onChange: (v: string) => void; label: string }) {
  const gone = !!value && !d.roles.some((r) => r.id === value);
  return <select aria-label={label} value={value} onChange={(e) => onChange(e.target.value)} className={`${inp} w-full ${gone ? "border-bad" : ""}`}>
    <option value="">— no role —</option>{d.roles.map((r) => <option key={r.id} value={r.id}>@{r.name}{r.botCanAssign ? "" : "  (above Cortana)"}</option>)}
    {gone && <option value={value}>— deleted role —</option>}</select>;
}
const roleState = (d: D, id: string) => { const r = d.roles.find((x) => x.id === id); return !id ? tag("wa", "NOT SET") : !r ? tag("er", "✕ ROLE DELETED") : !r.botCanAssign ? tag("er", "✕ ABOVE CORTANA") : tag("ok", "✓ OK"); };

/* ───────────── CORTANA SETUP WIZARD ───────────── */
const STEPS = ["Bot connected", "Server", "Key channels", "Staff roles", "Review & finish"];
function Nav({ s, back, next, recheck, canNext, nextL }: { s: S; back?: () => void; next: () => void; recheck: () => void; canNext: boolean; nextL: string }) {
  return <div className="mt-4 flex items-center gap-2">{back ? <button type="button" className={sec} onClick={back}>← BACK</button> : <span />}<span className="flex-1" />
    <button type="button" className={sec} disabled={s.busy} onClick={recheck}>{s.busy ? "WORKING…" : "⟳ RE-CHECK"}</button>
    <button type="button" className={pri} disabled={s.busy || !canNext} onClick={next}>{nextL}</button></div>;
}
export function SetupWizard() {
  const s = useSetup("panel-cmd-cortana");
  const [step, setStep] = useState<number | null>(null);
  const [staff, setStaff] = useState<Record<string, string> | null>(null);
  const go = (n: number) => { setStep(n); void window.cn.hub.discordSetupAction({ action: "step", step: n }); };
  return <Shell title="✦ Cortana Setup Wizard" sub="STEP-BY-STEP SETUP · RUN ONCE, OR AGAIN AFTER BIG SERVER CHANGES · PROGRESS SAVES AFTER EACH STEP" s={s}>{(d) => {
    const cur = step ?? Math.min(5, Math.max(1, d.setupStep || 1));
    const chOk = (id: string) => !!d.channels.find((c) => c.id === id)?.botCanSend;
    const st = staff ?? Object.fromEntries(Object.keys(STAFF_L).map((r) => [r, d.staff[r]?.[0] ?? ""]));
    const done = [d.bot.online, !!d.bot.guildName && !d.bot.missingPerms.length, d.keyChannels.filter((k) => k.needed).every((k) => chOk(k.channelId)), Object.values(d.staff).some((x) => x.length > 0)];
    const recheck = async () => { if (await s.act({ action: "sync" }, "✓ RE-CHECKED WITH DISCORD")) setStaff(null); };
    const saveStaff = async () => {
      const map = Object.fromEntries(Object.keys(STAFF_L).map((r) => { const id = st[r] ?? "", rest = (d.staff[r] ?? []).slice(1).filter((x) => x !== id); return [r, id ? [id, ...rest] : rest]; }));
      if (await s.act({ action: "staff", map }, "✓ STAFF ROLES SAVED")) { setStaff(null); go(5); }
    };
    return <>
      {d.setupDoneISO && <p className="mb-3 mt-0 text-[12px] text-ok">✓ Setup finished {ago(d.setupDoneISO)}. You can run it again any time.</p>}
      <ol className="mb-4 grid list-none grid-cols-5 gap-1.5 p-0">{STEPS.map((l, i) => { const n = i + 1, on = n === cur, ok = n < 5 && done[i];
        return <li key={l}><button type="button" onClick={() => go(n)} aria-current={on ? "step" : undefined} className={`w-full border bg-panel px-2.5 py-2 text-left text-[13px] font-semibold ${on ? "border-[#9cbf4a] text-white shadow-[inset_0_-3px_0_#9cbf4a]" : ok ? "border-ok/40 text-ok" : "border-white/10 text-dim"}`}>
          <small className="block text-[9.5px] tracking-[2px]">STEP {n}</small>{ok ? "✓ " : ""}{l}</button></li>; })}</ol>

      {cur === 1 && <Card h="STEP 1 — IS CORTANA CONNECTED?">
        <div className="text-[14px]">{d.bot.online ? <b className="text-ok">● {d.bot.botTag.split("#")[0]} is online.</b> : <b className="text-bad">● Cortana is offline.</b>}</div>
        {!d.bot.online && <p className="text-[12.5px] text-dim">Start Cortana on the bot server (PM2: Cortana_V2), then press Re-check.</p>}
        <Nav s={s} next={() => go(2)} recheck={() => void recheck()} canNext={d.bot.online} nextL="NEXT: SERVER →" /></Card>}

      {cur === 2 && <Card h="STEP 2 — DISCORD SERVER">
        <div className="grid grid-cols-3 gap-2.5"><Stat l="SERVER" v={d.bot.guildName || "—"} /><Stat l="MEMBERS" v={String(d.bot.memberCount ?? "—")} /><Stat l="MISSING PERMISSIONS" v={String(d.bot.missingPerms.length)} c={d.bot.missingPerms.length ? "#ff4d4d" : "#22e07a"} /></div>
        {d.bot.missingPerms.length > 0 && <div className="mt-3"><Warn>Give the Cortana role these permissions in Discord (Server Settings → Roles): <b>{d.bot.missingPerms.join(", ")}</b>. Then press Re-check.</Warn></div>}
        <Nav s={s} back={() => go(1)} next={() => go(3)} recheck={() => void recheck()} canNext nextL="NEXT: KEY CHANNELS →" /></Card>}

      {cur === 3 && <Card h="STEP 3 — KEY CHANNELS">
        <p className="mt-0 text-[12px] text-dim">Tell Cortana where to post. Each change saves straight away. More options (welcome text, tickets, pings) stay in Cortana Setup on the website.</p>
        <table className="w-full border-collapse"><thead><tr><th className={th}>USED FOR</th><th className={th}>CHANNEL</th><th className={th}>CORTANA CAN POST</th></tr></thead><tbody>
          {d.keyChannels.map((k) => <tr key={k.path}><td className={td}>{k.label}{!k.needed && <small className="text-dim"> · optional</small>}</td>
            <td className={`${td} w-[45%]`}><ChanSelect d={d} label={k.label} value={k.channelId} onChange={(v) => void s.act({ action: "channel", path: k.path, channelId: v }, "✓ SAVED")} /></td>
            <td className={td}>{!k.channelId ? (k.needed ? tag("wa", "PICK ONE") : tag("mu", "OFF")) : chOk(k.channelId) ? tag("ok", "✓ YES") : tag("er", "✕ NO PERMISSION")}</td></tr>)}</tbody></table>
        {d.keyChannels.some((k) => k.channelId && !chOk(k.channelId)) && <div className="mt-3"><Warn>Cortana can't post in a channel above. Give the Cortana role <b>View Channel</b> + <b>Send Messages</b> there, then press Re-check.</Warn></div>}
        <Nav s={s} back={() => go(2)} next={() => go(4)} recheck={() => void recheck()} canNext nextL="NEXT: STAFF ROLES →" /></Card>}

      {cur === 4 && <Card h="STEP 4 — STAFF ROLES">
        <p className="mt-0 text-[12px] text-dim">The main Discord role for each staff level. Staff roles can still post during a Lockdown. Extra roles are kept — edit them all in Discord Role Map.</p>
        <table className="w-full border-collapse"><thead><tr><th className={th}>STAFF LEVEL</th><th className={th}>DISCORD ROLE</th><th className={th}>MEMBERS</th><th className={th} /></tr></thead><tbody>
          {Object.entries(STAFF_L).map(([r, l]) => <tr key={r}><td className={td}>{l}</td><td className={`${td} w-[45%]`}><RoleSelect d={d} label={l} value={st[r] ?? ""} onChange={(v) => setStaff({ ...st, [r]: v })} /></td>
            <td className={td}>{d.staffCounts[r] ?? 0}</td><td className={td}>{roleState(d, st[r] ?? "")}</td></tr>)}</tbody></table>
        <Nav s={s} back={() => go(3)} next={() => void saveStaff()} recheck={() => void recheck()} canNext nextL="SAVE & NEXT →" /></Card>}

      {cur === 5 && <Card h="STEP 5 — REVIEW & FINISH">
        <ul className="m-0 list-none p-0 text-[13px]">{STEPS.slice(0, 4).map((l, i) => <li key={l} className="flex items-center border-b border-white/5 py-1.5"><span className="flex-1">{l}</span>{done[i] ? tag("ok", "✓ OK") : tag("wa", "CHECK")}<button type="button" className="ml-3 text-[11px] text-cyan underline" onClick={() => go(i + 1)}>open</button></li>)}</ul>
        {done.some((x) => !x) && <p className="text-[12px] text-[#f59e0b]">Some steps need a look. You can still finish and fix them later.</p>}
        <Nav s={s} back={() => go(4)} next={() => void s.act({ action: "finish" }, "✓ CORTANA SETUP FINISHED")} recheck={() => void recheck()} canNext nextL="✓ FINISH" /></Card>}
    </>;
  }}</Shell>;
}

/* ───────────── DISCORD SYNC ───────────── */
const KIND: Record<string, [Tone, string]> = { added: ["ok", "ADDED"], renamed: ["in", "RENAMED"], removed: ["er", "REMOVED"], left: ["wa", "LEFT"], joined: ["ok", "JOINED"] };
export function DiscordSync() {
  const s = useSetup("panel-discord-sync");
  return <Shell title="⟳ Discord Sync" sub="KEEP THE HUB'S COPY OF CHANNELS, ROLES AND MEMBERS UP TO DATE WITH DISCORD" s={s}>{(d) => {
    const c = d.sync.counts, fresh = !!d.sync.atISO && Date.now() - Date.parse(d.sync.atISO) < 30 * 60000;
    return <>
      {d.goneRoles.length > 0 && <Warn>A mapped role was deleted in Discord. Fix it in <b>Discord Role Map</b>.</Warn>}
      <div className="mb-4 grid grid-cols-2 gap-2.5 lg:grid-cols-4">
        <Stat l="CHANNELS" v={String(c.channels ?? "—")} /><Stat l="ROLES" v={String(c.roles ?? "—")} /><Stat l="MEMBERS" v={String(c.members ?? "—")} />
        <Stat l={d.sync.atISO ? `LAST SYNC ${ukTime(d.sync.atISO)} (${ago(d.sync.atISO)})` : "LAST SYNC"} v={!d.sync.atISO ? "NEVER" : fresh ? "● OK" : "● OLD"} c={fresh ? "#22e07a" : "#f59e0b"} /></div>
      <Card h="CONTROLS" right={<>
        <label className="flex cursor-pointer items-center gap-2 text-[12.5px]"><input type="checkbox" checked={d.autoSync} disabled={s.busy} onChange={(e) => void s.act({ action: "autosync", on: e.target.checked }, e.target.checked ? "✓ AUTO-SYNC ON" : "AUTO-SYNC OFF")} /> Auto-sync every 15 min</label>
        <button type="button" className={pri} disabled={s.busy || !d.bot.online} onClick={() => void s.act({ action: "sync" }, "✓ SYNCED WITH DISCORD")}>{s.busy ? "SYNCING…" : "⟳ SYNC NOW"}</button></>}>
        <p className="m-0 text-[12px] text-dim">{d.bot.online ? "Cortana also syncs by herself when a channel or role changes in Discord." : "Cortana is offline — sync is not possible right now."}</p></Card>
      <Card h={`LATEST CHANGES${d.sync.changesAtISO ? ` · FOUND ${ukTime(d.sync.changesAtISO)} (${ago(d.sync.changesAtISO)})` : ""}`}>
        {!d.sync.changes.length ? <p className="m-0 text-[12px] text-dim">No changes yet.</p> :
          <table className="w-full border-collapse"><tbody>{d.sync.changes.map((x, i) => { const [tn, tl] = KIND[x.kind] ?? (["mu", x.kind.toUpperCase()] as [Tone, string]);
            return <tr key={i}><td className={`${td} w-[100px]`}>{tag(tn, tl)}</td><td className={td}>{x.text}</td><td className={`${td} font-mono text-[11px] text-dim`}>{x.what}</td></tr>; })}</tbody></table>}</Card>
      <Card h="SYNC HISTORY">
        {!d.sync.history.length ? <p className="m-0 text-[12px] text-dim">No syncs recorded yet.</p> :
        <table className="w-full border-collapse"><thead><tr><th className={th}>TIME</th><th className={th}>BY</th><th className={th}>RESULT</th></tr></thead><tbody>
          {d.sync.history.map((h, i) => <tr key={i}><td className={`${td} font-mono text-[11.5px]`}>{ukTime(h.atISO, { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" })}</td><td className={td}>{h.by}</td><td className={td}>{tag("ok", "OK")} {h.changes ? `${h.changes} change${h.changes > 1 ? "s" : ""}` : "no changes"}</td></tr>)}</tbody></table>}</Card>
    </>;
  }}</Shell>;
}

/* ───────────── DISCORD CONNECTIONS (invite link + webhooks — same as website Settings) ───────────── */
const CONN: Record<string, [Tone, string]> = { ok: ["ok", "● CONNECTED"], never: ["wa", "◐ NEVER SIGNED IN"], left: ["er", "○ LEFT DISCORD"], none: ["mu", "NO DISCORD"] };
export function DiscordConnections({ me }: { me: string }) {
  const s = useSetup("panel-cmd-settings");
  const [tab, setTab] = useState<"discord" | "hooks" | "members">("discord");
  const [q, setQ] = useState("");
  const [show, setShow] = useState("all");
  const [file, setFile] = useState<string | null>(null);
  const [invite, setInvite] = useState<string | null>(null);
  const [hooks, setHooks] = useState<Record<string, string>>({});
  return <Shell title="🔗 Discord Connections" sub="COMMANDER / DEVELOPER ONLY · WEBHOOK LINKS ARE NEVER SHOWN IN FULL" s={s}>{(d) => {
    const inv = invite ?? d.invite;
    const tb = (k: "discord" | "hooks" | "members", l: string) => <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => setTab(k)}
      className={`border px-4 py-1.5 text-[11px] tracking-[2px] ${tab === k ? "border-[#f59e0b] text-[#f59e0b]" : "border-white/10 text-dim hover:text-white"}`}>{l}</button>;
    const saveHooks = async () => { if (await s.act({ action: "webhooks", hooks }, "✓ WEBHOOKS SAVED")) setHooks({}); };
    return <>
      <div role="tablist" className="mb-3 flex gap-1.5">{tb("discord", "DISCORD")}{tb("hooks", "WEBHOOKS")}{tb("members", "MEMBERS CONNECTION")}</div>
      {file && <FileWindow id={file} me={me} onClose={() => setFile(null)} />}
      {tab === "members" ? (() => {
        const n = (k: string) => d.connections.filter((c) => c.status === k).length;
        const rows = d.connections.filter((c) => (show === "all" || c.status === show) && (!q || `${c.name} ${c.discordName}`.toLowerCase().includes(q.toLowerCase())));
        const when = (iso: string) => !iso ? "—" : Date.now() - Date.parse(iso) < 864e5 && new Date(iso).toDateString() === new Date().toDateString() ? `today ${ukTime(iso)}` : ago(iso);
        return <>
          <div className="mb-3 grid grid-cols-2 gap-2.5 lg:grid-cols-4"><Stat l="● CONNECTED" v={String(n("ok"))} c="#22e07a" /><Stat l="◐ IN DISCORD · NEVER SIGNED IN" v={String(n("never"))} c="#f59e0b" />
            <Stat l="○ DISCONNECTED · LEFT DISCORD" v={String(n("left"))} c="#ff4d4d" /><Stat l="NO DISCORD ON FILE" v={String(n("none"))} c="#8a9a9a" /></div>
          <Card>
            <div className="mb-2.5 flex gap-2"><input aria-label="Search" placeholder="Search name or Discord…" value={q} onChange={(e) => setQ(e.target.value)} className={`${inp} flex-1`} />
              <select aria-label="Show" value={show} onChange={(e) => setShow(e.target.value)} className={`${inp} w-[200px]`}><option value="all">Show: all</option><option value="ok">Connected</option><option value="never">Never signed in</option><option value="left">Disconnected</option><option value="none">No Discord</option></select></div>
            {!rows.length ? <p className="m-0 py-4 text-center text-[12px] text-dim">No matches.</p> :
            <table className="w-full border-collapse"><thead><tr><th className={th}>MEMBER</th><th className={th}>PLATOON</th><th className={th}>DISCORD</th><th className={th}>STATUS</th><th className={th}>LAST SIGN-IN</th></tr></thead><tbody>
              {rows.map((c) => <tr key={c.uid}><td className={td}><button type="button" className="text-left hover:text-cyan hover:underline" onClick={() => setFile(c.uid)}>{c.name}</button></td><td className={td}>{c.platoon || "—"}</td>
                <td className={`${td} font-mono text-[11.5px] text-dim`}>{c.discordName || "—"}</td>
                <td className={td}>{tag(...CONN[c.status]!)}{c.leftISO && <small className="ml-2 text-dim">left {new Date(c.leftISO).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}</small>}</td>
                <td className={`${td} font-mono text-[11.5px] text-dim`}>{when(c.lastSignInISO)}</td></tr>)}</tbody></table>}
            <p className="mb-0 mt-2 text-[11.5px] text-dim">Read only — updates after each Discord Sync. CONNECTED = in the 505th Discord and has signed in to the website or Hub. LEFT DISCORD = their Discord account isn't in the server any more. Click a name to open their personnel file.</p></Card>
        </>;
      })() : tab === "discord" ? <Card>
        <label htmlFor="cnInv" className="mb-1.5 block text-[10px] tracking-[2px] text-dim">DISCORD INVITE LINK (WEBSITE "JOIN DISCORD" BUTTONS)</label>
        <div className="flex gap-2"><input id="cnInv" value={inv} onChange={(e) => setInvite(e.target.value)} placeholder="https://discord.gg/…" className={`${inp} flex-1`} />
          <button type="button" className={sec} disabled={!inv} onClick={() => window.open(inv, "_blank")}>TEST LINK</button></div>
        <div className="mt-3 flex justify-end"><button type="button" className={`${btn} border-[#f59e0b] bg-[#f59e0b] text-black`} disabled={s.busy || inv === d.invite}
          onClick={() => void s.act({ action: "invite", url: inv.trim() }, "✓ INVITE LINK SAVED").then((ok) => ok && setInvite(null))}>{s.busy ? "SAVING…" : "SAVE"}</button></div></Card>
      : <Card>
        <p className="mt-0 text-[11.5px] text-dim">Where the terminal posts notices. Saved links show as ••••• — paste a new one to replace it; leave empty to keep.</p>
        {d.hooks.map((h) => <div key={h.key} className="grid grid-cols-[210px_1fr_auto] items-center gap-3 border-b border-white/5 py-2">
          <div><b className="text-[12px] tracking-[2px]">{h.label}</b><small className="block text-[11px] text-dim">{h.desc}</small></div>
          <input aria-label={`${h.label} webhook`} value={hooks[h.key] ?? ""} onChange={(e) => setHooks({ ...hooks, [h.key]: e.target.value })}
            placeholder={h.set ? `•••••••••••••••${h.last4}  (SET — PASTE TO REPLACE)` : "NOT SET — PASTE A DISCORD WEBHOOK LINK"} className={inp} />
          {hooks[h.key]?.trim() ? tag("in", "NEW") : h.set ? tag("ok", "✓ SET") : tag("mu", "EMPTY")}</div>)}
        <div className="mt-3 flex justify-end"><button type="button" className={`${btn} border-[#f59e0b] bg-[#f59e0b] text-black`} disabled={s.busy || !Object.values(hooks).some((v) => v.trim())} onClick={() => void saveHooks()}>{s.busy ? "SAVING…" : "SAVE"}</button></div></Card>}
    </>;
  }}</Shell>;
}

/* ───────────── DISCORD ROLE MAP ───────────── */
type Ed = { ranks: Record<string, string>; units: Record<string, string>; staff: Record<string, string[]> };
export function RoleMap() {
  const s = useSetup("panel-cmd-rolesync");
  const [ed, setEd] = useState<Ed | null>(null);
  const [preview, setPreview] = useState(false);
  return <Shell title="⇄ Discord Role Map" sub="WHICH DISCORD ROLE GOES WITH EACH RANK, PLATOON AND STAFF LEVEL · CORTANA USES THIS TO GIVE ROLES" s={s}>{(d) => {
    const base: Ed = { ranks: Object.fromEntries(d.ranks.map((r) => [r.key, r.roleId])), units: Object.fromEntries(d.units.map((r) => [r.key, r.roleId])), staff: d.staff };
    const v = ed ?? base;
    const rn = (id: string) => (id ? "@" + (d.roles.find((r) => r.id === id)?.name ?? "deleted role") : "no role");
    const short = (k: string) => k.split("/").pop()!.trim();
    const diffs: [string, string, string, number][] = [
      ...d.ranks.filter((r) => (v.ranks[r.key] ?? "") !== r.roleId).map((r): [string, string, string, number] => [short(r.key), rn(r.roleId), rn(v.ranks[r.key] ?? ""), r.count]),
      ...d.units.filter((r) => (v.units[r.key] ?? "") !== r.roleId).map((r): [string, string, string, number] => [r.key, rn(r.roleId), rn(v.units[r.key] ?? ""), r.count]),
      ...Object.keys(STAFF_L).filter((k) => (v.staff[k]?.[0] ?? "") !== (d.staff[k]?.[0] ?? "")).map((k): [string, string, string, number] => [STAFF_L[k]!, rn(d.staff[k]?.[0] ?? ""), rn(v.staff[k]?.[0] ?? ""), d.staffCounts[k] ?? 0]),
    ];
    const save = async () => {
      if (!(await s.act({ action: "rolemap", ranks: v.ranks, units: v.units }))) return;
      if (await s.act({ action: "staff", map: v.staff }, "✓ ROLE MAP SAVED")) { setEd(null); setPreview(false); }
    };
    const row = (key: string, label: string, id: string, count: number, set: (x: string) => void) => <tr key={key}><td className={td}>{label}</td><td className={`${td} w-[45%]`}><RoleSelect d={d} label={`Discord role for ${label}`} value={id} onChange={set} /></td><td className={td}>{count}</td><td className={td}>{roleState(d, id)}</td></tr>;
    const head = <thead><tr><th className={th}>NAME</th><th className={th}>DISCORD ROLE</th><th className={th}>MEMBERS</th><th className={th} /></tr></thead>;
    return <>
      {d.goneRoles.length > 0 && <Warn>{d.goneRoles.length} problem{d.goneRoles.length > 1 ? "s" : ""}: a role was deleted in Discord for <b>{d.goneRoles.map((g) => STAFF_L[g] ?? short(g)).join(", ")}</b>. Pick a new role.</Warn>}
      <Card h="RANKS" right={<small className="text-[11px] text-dim">Members get the role for their rank only · ranks nobody holds are hidden</small>}>
        <table className="w-full border-collapse">{head}<tbody>{d.ranks.map((r) => row(r.key, short(r.key), v.ranks[r.key] ?? "", r.count, (x) => setEd({ ...v, ranks: { ...v.ranks, [r.key]: x } })))}</tbody></table></Card>
      <div className="grid gap-4 xl:grid-cols-2">
        <Card h="PLATOONS"><table className="w-full border-collapse">{head}<tbody>{d.units.map((r) => row(r.key, r.key, v.units[r.key] ?? "", r.count, (x) => setEd({ ...v, units: { ...v.units, [r.key]: x } })))}</tbody></table></Card>
        <Card h={<>STAFF ROLES {tag("in", "CAN POST DURING LOCKDOWN")}</>}><table className="w-full border-collapse">{head}<tbody>{Object.entries(STAFF_L).map(([k, l]) => row(k, l + ((v.staff[k]?.length ?? 0) > 1 ? ` (+${v.staff[k]!.length - 1})` : ""), v.staff[k]?.[0] ?? "", d.staffCounts[k] ?? 0,
          (x) => { const rest = (v.staff[k] ?? []).slice(1).filter((y) => y !== x); setEd({ ...v, staff: { ...v.staff, [k]: x ? [x, ...rest] : rest } }); }))}</tbody></table>
          <p className="mb-0 mt-2 text-[11px] text-dim">(+n) = extra Discord roles for that level, set on the website. They are kept.</p></Card></div>
      {preview && <Card h="PREVIEW — CHANGES BEFORE SAVING">{!diffs.length ? <p className="m-0 text-[12px] text-dim">Nothing changed.</p> :
        <table className="w-full border-collapse"><thead><tr><th className={th}>ROW</th><th className={th}>NOW</th><th className={th}>AFTER SAVE</th><th className={th}>MEMBERS AFFECTED</th></tr></thead><tbody>
          {diffs.map(([l, a, b, c]) => <tr key={l}><td className={td}>{l}</td><td className={`${td} text-dim`}>{a}</td><td className={`${td} text-ok`}>{b}</td><td className={td}>{c}</td></tr>)}</tbody></table>}</Card>}
      <div className="flex items-center justify-end gap-2"><span className="flex-1 text-[11.5px] text-dim">{diffs.length ? `${diffs.length} unsaved change${diffs.length > 1 ? "s" : ""} · nothing changes in Discord until you press Save` : "Saved"}</span>
        {ed && <button type="button" className={sec} onClick={() => { setEd(null); setPreview(false); }}>UNDO</button>}
        <button type="button" className={sec} onClick={() => setPreview(!preview)}>{preview ? "HIDE PREVIEW" : "PREVIEW CHANGES"}</button>
        <button type="button" className={pri} disabled={!diffs.length || s.busy} onClick={() => void save()}>{s.busy ? "SAVING…" : "SAVE MAP"}</button></div>
    </>;
  }}</Shell>;
}
