import { useCallback, useEffect, useRef, useState } from "react";
import type { InviteItem } from "../../../preload/api";
import { openProject } from "../openItem";
import logo from "../../../../assets/logo.png";

/**
 * INVITE CARD (approved 2026-12-22): a project invite in the middle of the screen, over any page.
 * Waits while: the Hub isn't in front · do not disturb · you're typing (or your text is still in the box you're in) · another window (form,
 * confirm box, PIN lock) is open. This is checked again for every invite, not only the first.
 * Accept → opens the project. Decline → tells the sender. Later / ✕ / Esc → closed until the Hub is started again,
 * reopened after an hour, or the sender reminds you. Several invites share one card (1 of 3); after Accept the rest wait
 * 2 minutes, so you can look at the project first.
 * Showing the card tells the sender "Seen". Shared notes don't use it (nothing to answer).
 */
const keyOf = (i: InviteItem) => `${i.id}:${i.remindedISO || i.atISO}`;
const TYPING_MS = 15_000;
const HOUR = 3_600_000;
const AFTER_ACCEPT_MS = 120_000;
const editable = (t: Element | null): t is HTMLElement => !!t && (/^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) || (t as HTMLElement).isContentEditable);
/** The cursor is in a box that has text in it (an unfinished comment, note, task …). */
const unfinished = () => { const t = document.activeElement; return editable(t) && !/^(SELECT)$/.test(t.tagName) && !/^(checkbox|radio|range|button)$/.test((t as HTMLInputElement).type ?? "") && !!((t as HTMLInputElement).value ?? t.textContent ?? "").trim(); };

/** A visible pop-up window of any page (hidden pages stay mounted, so check it is really on screen). */
const windowOpen = () => [...document.querySelectorAll<HTMLElement>('.fixed.inset-0, [aria-modal="true"]')].some((e) => !e.closest("[data-invite-card]") && e.getClientRects().length > 0);

export function InviteCard(p: { invites: InviteItem[]; locked: boolean; quiet: () => boolean; onPage: (id: string) => void; onWarn: (m: string) => void }) {
  const [off, setOff] = useState<ReadonlySet<string>>(new Set()); // answered or "later"
  const [openKey, setOpenKey] = useState(""); // the invite on screen; another one must pass the checks first
  const [done, setDone] = useState(0);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [note, setNote] = useState("");
  const pause = useRef(0);
  const box = useRef<HTMLDivElement>(null);
  const back = useRef<HTMLElement | null>(null);
  const lastKey = useRef(0);
  const seen = useRef(new Set<string>());
  const quiet = useRef(p.quiet); quiet.current = p.quiet;
  const locked = useRef(p.locked); locked.current = p.locked;
  const queue = p.invites.filter((i) => !off.has(keyOf(i)));
  const cur = queue[0];
  const key = cur ? keyOf(cur) : "";

  useEffect(() => {
    const k = (e: Event) => { if (editable(e.target as Element | null)) lastKey.current = Date.now(); };
    addEventListener("keydown", k, true);
    addEventListener("input", k, true); // paste, speech, pickers
    // Back after an hour in the tray counts as opening the Hub again.
    let hiddenAt = 0;
    const vis = () => { if (document.hidden) hiddenAt = Date.now(); else if (hiddenAt && Date.now() - hiddenAt > HOUR) setOff(new Set()); };
    document.addEventListener("visibilitychange", vis);
    return () => { removeEventListener("keydown", k, true); removeEventListener("input", k, true); document.removeEventListener("visibilitychange", vis); };
  }, []);

  // Wait for a good moment.
  useEffect(() => {
    if (!key || openKey === key) return;
    const go = () => {
      if (document.hidden || !document.hasFocus() || locked.current || quiet.current() || Date.now() < pause.current || Date.now() - lastKey.current < TYPING_MS || unfinished() || windowOpen()) return;
      back.current = document.activeElement as HTMLElement | null;
      setErr(""); setOpenKey(key);
    };
    go();
    const t = setInterval(go, 1000);
    return () => clearInterval(t);
  }, [key, openKey]);
  const shown = !!cur && openKey === key && !p.locked;
  useEffect(() => { if (!key) { setDone(0); setOpenKey(""); } }, [key]);
  useEffect(() => { if (!note) return; const t = setTimeout(() => setNote(""), 4000); return () => clearTimeout(t); }, [note]);
  // Focus the card itself, never a button: a stray Enter or Space can't answer for you.
  useEffect(() => {
    if (shown) { box.current?.focus(); return () => { if (back.current?.isConnected) back.current.focus(); back.current = null; }; }
  }, [shown, key]);
  // Tell the sender "Seen". No connection → try again, 5 times in all.
  useEffect(() => {
    if (!shown || !cur || seen.current.has(key)) return;
    seen.current.add(key);
    const send = async (n: number) => {
      const r = await window.cn.hub.projectsAction({ action: "invite.seen", id: cur.id, inviteAt: cur.atISO }).catch(() => ({ error: "offline" }));
      if (r.error && n < 5) setTimeout(() => void send(n + 1), 30_000);
    };
    void send(1);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shown, key]);

  const hide = useCallback((keys: string[]) => setOff((o) => new Set([...o, ...keys])), []);
  const laterAll = () => { if (busy) return; hide(queue.map(keyOf)); };
  const toast = note ? <div role="status" className="fixed bottom-3 left-1/2 z-[91] -translate-x-1/2 border border-ok bg-panel px-4 py-2 text-[13px] text-ok">✓ {note}</div> : null;
  if (!shown || !cur) return toast;

  const answer = async (accept: boolean) => {
    box.current?.focus(); // before the buttons switch off, so the keyboard stays in the card
    setBusy(true); setErr("");
    const r = await window.cn.hub.projectsAction({ action: "respond", id: cur.id, accept, inviteAt: cur.atISO }).catch(() => ({ error: "Not sent. Check your connection and try again." }) as { error: string; warn?: boolean; msg?: string });
    setBusy(false);
    dispatchEvent(new Event("hub:refresh"));
    if (r.error) { setErr(r.error); return; }
    if (r.warn) p.onWarn(String(r.msg)); else setNote(accept ? `You joined ${cur.title}` : "Invite declined");
    if (accept) pause.current = Date.now() + AFTER_ACCEPT_MS;
    setDone((n) => n + 1); hide([key]);
    if (accept) openProject(cur.id, p.onPage);
  };
  const total = done + queue.length;
  const keys = (e: React.KeyboardEvent) => {
    e.stopPropagation();
    if (e.key === "Escape") { e.preventDefault(); laterAll(); return; }
    if (e.key !== "Tab") return;
    const b = [...(box.current?.querySelectorAll<HTMLButtonElement>("button:not(:disabled)") ?? [])];
    const i = b.indexOf(document.activeElement as HTMLButtonElement);
    e.preventDefault(); // Tab never leaves the card, also while it is sending
    if (!b.length) return;
    b[(i + (e.shiftKey ? (i < 0 ? 0 : -1) : 1) + b.length) % b.length]!.focus();
  };
  const plain = "min-h-[46px] flex-1 border border-white/30 px-3 text-[15px] text-white hover:border-white disabled:opacity-40";
  return (<>
    {toast}
    <div key={key} data-invite-card className="fixed inset-0 z-[90] grid place-items-center bg-black/70 p-5 backdrop-blur-[2px]">
      <div ref={box} tabIndex={-1} role="dialog" aria-modal="true" aria-labelledby="inv-t" onKeyDown={keys}
        className="cfm-pop max-h-full w-[540px] max-w-full overflow-auto border border-cyan bg-panel shadow-[0_18px_50px_rgba(0,0,0,.7),0_0_30px_rgba(0,217,255,.25)] outline-none">
        <div className="flex items-center gap-2 border-b border-cyan/15 px-4 py-2 text-[12px] tracking-[2px] text-dim"><img src={logo} alt="" className="h-6 w-6 object-contain" />505TH COMMAND NETWORK
          {total > 1 && <span className="ml-auto text-cyan">{done + 1} of {total}</span>}
          <button type="button" aria-label="Close, answer later" disabled={busy} onClick={laterAll} className={`${total > 1 ? "ml-3" : "ml-auto"} px-2 py-1 text-[15px] tracking-normal text-dim hover:text-white`}>{queue.length > 1 ? <span className="text-[12px]">Close all ✕</span> : "✕"}</button></div>
        <div className="px-6 pb-4 pt-5">
          <p className="m-0 text-[15px] text-cyan">{cur.remindedISO ? "Reminder: you have an invite" : "You have an invite"}</p>
          <h2 id="inv-t" className="my-2 break-words font-head text-[28px] font-bold leading-[1.15] text-white">{cur.by} invited you to {cur.title}</h2>
          <p className="m-0 text-[14px] text-[#c6d0da]">A project is a shared task list with pictures and team chat.</p>
          <dl className="mb-0 mt-3 grid grid-cols-[130px_1fr] gap-y-1.5 border border-white/10 bg-panel2 px-3.5 py-3 text-[14px]">
            <dt className="text-dim">You can</dt><dd className="m-0 text-white">{cur.role === "viewer" ? "read and comment (viewer)" : "add and finish tasks (editor)"}</dd>
            {cur.message && <><dt className="text-dim">Message</dt><dd className="m-0 break-words text-white">“{cur.message}”</dd></>}
            <dt className="text-dim">Find it later</dt><dd className="m-0 text-white">Workspace → Project Tracker</dd></dl>
          {err && <p role="alert" className="mb-0 mt-3 border-l-[3px] border-bad bg-bad/10 px-3 py-2 text-[14px] text-white">⚠ {err}</p>}
        </div>
        <div className="flex flex-wrap gap-2.5 px-6 pb-6">
          <button type="button" disabled={busy} onClick={() => void answer(true)} className="min-h-[46px] flex-[2_1_180px] border border-ok bg-ok px-4 font-head text-[17px] font-bold text-black hover:brightness-110 disabled:opacity-50">{busy ? "Sending…" : "Accept and open"}</button>
          <button type="button" disabled={busy} onClick={() => { hide([key]); setDone((n) => n + 1); }} className={plain}>Later</button>
          <button type="button" disabled={busy} onClick={() => void answer(false)} className={plain}>Decline</button>
        </div>
      </div>
    </div>
  </>);
}
