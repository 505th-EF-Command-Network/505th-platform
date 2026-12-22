import { useEffect, useRef } from "react";
import type { Summary } from "../../preload/api";
import { alertKind } from "./settings";

/**
 * Open the exact project / note / chat from an alert (🔔 list, Dashboard widget, pop-up card).
 * The page may not be loaded yet, so the id waits here until the page asks for it.
 */
type Kind = "project" | "note" | "chat" | "point";
type Alert = Summary["alerts"][number];
const waiting: Partial<Record<Kind, string>> = {};

/** In a page: run cb(id) when someone wants that item opened (also if it was asked for before the page loaded). */
export function useOpenItem(kind: Kind, cb: (id: string) => void) {
  const f = useRef(cb); f.current = cb;
  useEffect(() => {
    const go = () => { const id = waiting[kind]; if (!id) return; delete waiting[kind]; f.current(id); };
    go();
    addEventListener("hub:item", go);
    return () => removeEventListener("hub:item", go);
  }, [kind]);
}

/** Which page an alert belongs to. null = nothing to open (it is only marked as read). */
export function alertPage(a: Alert): string | null {
  if (a.event?.startsWith("roadmap.")) return "panel-roadmap";
  if (a.projectId) return "panel-projects";
  if (a.noteId) return "panel-notes";
  switch (alertKind(a)) {
    case "project": case "invite": return "panel-projects";
    case "tag": return a.type === "message" ? "panel-msg2" : "panel-projects";
    case "message": return "panel-msg2";
    case "note": return "panel-notes";
    case "ticket": return "panel-tickets";
    case "bct": return "panel-register";
    case "op": return "panel-events";
    case "staff": return "dashboard";
    default: return null;
  }
}

/** Open one project by its id (e.g. an invite was accepted). */
export function openProject(id: string, onPage: (id: string) => void) {
  waiting.project = id;
  onPage("panel-projects");
  dispatchEvent(new Event("hub:item"));
}

/** Open one roadmap point (from its project). */
export function openPoint(id: string, onPage: (id: string) => void) {
  waiting.point = id;
  onPage("panel-roadmap");
  dispatchEvent(new Event("hub:item"));
}

/** Alert clicked → open its page and the exact item. */
export function openAlert(a: Alert, onPage: (id: string) => void) {
  const pg = alertPage(a);
  if (a.projectId) waiting.project = a.projectId; else if (a.noteId) waiting.note = a.noteId; else if (a.convId) waiting.chat = a.convId;
  if (pg) onPage(pg);
  dispatchEvent(new Event("hub:item"));
}
