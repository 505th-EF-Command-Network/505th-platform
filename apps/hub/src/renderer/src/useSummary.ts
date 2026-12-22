import { useCallback, useEffect, useRef, useState } from "react";
import type { Summary } from "../../preload/api";

/** Topics on the 505th Net that change what the Dashboard shows. */
// bot_status removed 16 Nov: Cortana heartbeat (every 10 s) made every Hub reload the Dashboard 6×/min.
const TOPICS = new Set(["users", "presence_sessions", "community_events", "notifications", "attendance_events"]);

/** Loads /api/hub/summary, then reloads when the 505th Net signals a change (and every 2 min as a backup). */
export function useSummary() {
  const [data, setData] = useState<Summary | null>(null);
  const [error, setError] = useState<string | null>(null);
  const busy = useRef(false), again = useRef(false);
  const load = useCallback(async () => {
    if (busy.current) { again.current = true; return; }
    busy.current = true;
    try {
      const r = await window.cn.hub.summary();
      if (r && "error" in r) setError(r.error);
      else if (r) { setData(r); setError(null); }
    } finally {
      busy.current = false;
      if (again.current) { again.current = false; void load(); }
    }
  }, []);
  useEffect(() => {
    void load();
    let t: ReturnType<typeof setTimeout> | undefined;
    const off = window.cn.net.onTopic((topic) => {
      if (!TOPICS.has(topic)) return;
      clearTimeout(t);
      t = setTimeout(() => void load(), 300); // several signals at once → one reload
    });
    // Backup only (live push does the work). Hub hidden in the tray: no timed calls — saves Vercel CPU (15 Nov).
    const timer = setInterval(() => { if (!document.hidden) void load(); }, 300_000);
    const vis = () => { if (!document.hidden) void load(); };
    document.addEventListener("visibilitychange", vis);
    const now = () => void load();
    addEventListener("hub:refresh", now); // e.g. an invite was answered → menu numbers
    return () => { off(); clearInterval(timer); clearTimeout(t); document.removeEventListener("visibilitychange", vis); removeEventListener("hub:refresh", now); };
  }, [load]);
  return { data, error, reload: load };
}
