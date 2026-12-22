/**
 * Command Terminal access grid (approved mock 2026-11-09).
 * Each member's role gives default access; Officer Management can grant or
 * remove single items per person (stored on users/{uid}.access as {key: 0|1}).
 * Pure: no database. Used by the server checks and sent to the browser for the menu.
 */

export const ROLE_LEVEL: Record<string, number> = {
  recruiter: 2,
  nco: 2.5,
  staff_nco: 3,
  officer: 4,
  developer: 4.5,
  commander: 5,
};

export type AccessItem = {
  key: string;
  label: string;
  group: "MANPOWER" | "OPERATIONS" | "DISCORD" | "WORKSPACE" | "SECURITY" | "COMMAND";
  /** Lowest role that gets it by default. */
  min: number;
  /** Developer / Commander only. Never granted to anyone else. */
  locked?: boolean;
};

export const ACCESS: AccessItem[] = [
  { key: "bct", label: "BCT Approvals", group: "MANPOWER", min: 2 },
  { key: "pers", label: "Personnel Files", group: "MANPOWER", min: 3 },
  { key: "roster", label: "Roster", group: "MANPOWER", min: 2.5 },
  { key: "oob", label: "Order of Battle", group: "MANPOWER", min: 3 },
  { key: "rstat", label: "Recruit Stats", group: "MANPOWER", min: 2.5 },
  { key: "promote", label: "Promote", group: "MANPOWER", min: 4 },
  { key: "att", label: "Attendance", group: "OPERATIONS", min: 2.5 },
  { key: "lock", label: "Lock Attendance", group: "OPERATIONS", min: 3 },
  { key: "aar", label: "AAR", group: "OPERATIONS", min: 2.5 },
  { key: "media", label: "Gallery / Videos", group: "OPERATIONS", min: 2.5 },
  { key: "tk", label: "Tickets", group: "DISCORD", min: 2 },
  { key: "tkrep", label: "Report Tickets", group: "DISCORD", min: 3 },
  { key: "ev", label: "Events", group: "DISCORD", min: 2.5 },
  { key: "send", label: "Send Message", group: "DISCORD", min: 2.5 },
  { key: "qu", label: "Quick Upload", group: "DISCORD", min: 3 },
  { key: "info", label: "Info Posts", group: "DISCORD", min: 3 },
  { key: "modw", label: "Warn / Timeout", group: "DISCORD", min: 2.5 },
  { key: "modk", label: "Kick / Ban", group: "DISCORD", min: 3 },
  { key: "proj", label: "Projects", group: "WORKSPACE", min: 3 },
  { key: "road", label: "Roadmap", group: "WORKSPACE", min: 3 },
  { key: "notes", label: "Notes", group: "WORKSPACE", min: 3 },
  { key: "web", label: "Website", group: "WORKSPACE", min: 3 },
  { key: "om", label: "Officer Management", group: "SECURITY", min: 3 },
  { key: "net", label: "Network + Restart", group: "SECURITY", min: 3 },
  { key: "audit", label: "Audit Log", group: "SECURITY", min: 4 },
  // Hub Access (release v0.1): who may use the Command Network app. Commander changes it; Developer can see it.
  { key: "hubacc", label: "Hub Access", group: "SECURITY", min: 4.5, locked: true },
  { key: "bot", label: "Bot Server", group: "COMMAND", min: 4.5, locked: true },
  { key: "set", label: "Settings", group: "COMMAND", min: 4.5, locked: true },
  { key: "ovr", label: "Overall Status", group: "COMMAND", min: 4.5, locked: true },
  // Command Centre pages (approved mock 2026-11-11). Developer / Commander by role; anyone else only via Command Access.
  { key: "cmd_status", label: "Unit Status", group: "COMMAND", min: 4.5, locked: true },
  { key: "cmd_sitrep", label: "SITREP", group: "COMMAND", min: 4.5, locked: true },
  { key: "cmd_staff", label: "Command Staff", group: "COMMAND", min: 4.5, locked: true },
  { key: "cmd_promote", label: "Command Promotions", group: "COMMAND", min: 4.5, locked: true },
  { key: "cmd_suspend", label: "Suspensions", group: "COMMAND", min: 4.5, locked: true },
];

/**
 * COMMAND ACCESS — the Commander can lend Command Centre parts to someone, optionally until a date.
 * Stored on users/{uid}.cmdGrant = { keys: [...], untilISO, by, byUid, reason, atISO } (written only by /api/terminal/cmd-access).
 * Command Access itself and the Commander role are never grantable.
 */
export const GRANTABLE = ["cmd_status", "cmd_sitrep", "cmd_staff", "cmd_promote", "cmd_suspend", "ovr", "bot", "set"] as const;
const GRANT_SET = new Set<string>(GRANTABLE);
export type CmdGrant = { keys?: string[]; untilISO?: string | null } | null | undefined;
/** Active grant keys (empty if expired / none). */
export function activeGrant(g: CmdGrant, now = Date.now()): string[] {
  if (!g || !Array.isArray(g.keys)) return [];
  if (g.untilISO && Date.parse(g.untilISO) <= now) return [];
  return g.keys.filter((k) => GRANT_SET.has(k));
}
/** Attach active grants to an access object (read by can()). */
export function withGrants(access: unknown, g: CmdGrant): Record<string, unknown> {
  const a = access && typeof access === "object" ? { ...(access as Record<string, unknown>) } : {};
  const keys = activeGrant(g);
  if (keys.length) a.__grants = keys;
  return a;
}

export const ACCESS_KEYS = new Set(ACCESS.map((a) => a.key));
const BY_KEY = new Map(ACCESS.map((a) => [a.key, a]));

export type Overrides = Record<string, 0 | 1>;

export const roleLevel = (role: string | null | undefined) => ROLE_LEVEL[role ?? ""] ?? 0;
export const hasTerminal = (role: string | null | undefined) => roleLevel(role) >= 2;

/** Clean an overrides object: known keys only, 0/1 only, never locked items. */
export function cleanOverrides(raw: unknown): Overrides {
  const out: Overrides = {};
  if (!raw || typeof raw !== "object") return out;
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    const item = BY_KEY.get(k);
    if (!item || item.locked) continue;
    if (v === 1 || v === true) out[k] = 1;
    else if (v === 0 || v === false) out[k] = 0;
  }
  return out;
}

/**
 * Role defaults (approved mock 2026-11-11): Developers / Command can change what each ROLE gets
 * (settings/role_access → { roles: { nco: { pers: 1 }, ... } }). Kept here as a module value so `can()` stays
 * sync and pure; the server (getActor) and Cortana load it with setRoleDefaults() before checking.
 * Commander and locked items are never changed. Per-person overrides still win.
 */
export const EDITABLE_ROLES = ["recruiter", "nco", "staff_nco", "officer"] as const;
/** Roles that always have every item. Role Access table and personal overrides can't take anything away (2026-11-11). */
export const FULL_ROLES = new Set(["commander", "developer"]);
let ROLE_DEFAULTS: Record<string, Overrides> = {};

/** Built-in (code) default for a role. */
export const builtInDefault = (role: string | null | undefined, key: string) => {
  const item = BY_KEY.get(key);
  return !!item && roleLevel(role) >= item.min;
};
/** Clean a stored role-defaults object: editable roles, known keys, 0/1, never locked, only real differences. */
export function cleanRoleDefaults(raw: unknown): Record<string, Overrides> {
  const out: Record<string, Overrides> = {};
  const src = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  for (const r of EDITABLE_ROLES) {
    const o = cleanOverrides(src[r]);
    for (const [k, v] of Object.entries(o)) if ((v === 1) === builtInDefault(r, k)) delete o[k];
    if (Object.keys(o).length) out[r] = o;
  }
  return out;
}
export function setRoleDefaults(raw: unknown) { ROLE_DEFAULTS = cleanRoleDefaults(raw); }
export const getRoleDefaults = () => ROLE_DEFAULTS;
/** What the role gets by default right now (role access table, else built-in). */
export function roleDefault(role: string | null | undefined, key: string): boolean {
  const o = ROLE_DEFAULTS[role ?? ""];
  if (o && key in o && !BY_KEY.get(key)?.locked) return o[key] === 1;
  return builtInDefault(role, key);
}

/** Does this role (plus per-person overrides) have the item? */
export function can(role: string | null | undefined, overrides: unknown, key: string): boolean {
  const item = BY_KEY.get(key);
  if (!item || !hasTerminal(role)) return false;
  if (FULL_ROLES.has(role ?? "")) return true;
  const gr = (overrides as { __grants?: unknown } | null)?.__grants;
  if (Array.isArray(gr) && GRANT_SET.has(key) && gr.includes(key)) return true;
  const lvl = roleLevel(role);
  if (item.locked) return lvl >= item.min;
  const o = cleanOverrides(overrides);
  if (key in o) return o[key] === 1;
  return roleDefault(role, key);
}

/** Every item → true/false for one member. */
export function effectiveAccess(role: string | null | undefined, overrides: unknown): Record<string, boolean> {
  return Object.fromEntries(ACCESS.map((a) => [a.key, can(role, overrides, a.key)]));
}

/** Drop overrides that equal the role default, so "changed" means really changed. */
export function normaliseOverrides(role: string, raw: unknown): Overrides {
  const o = cleanOverrides(raw);
  for (const [k, v] of Object.entries(o)) if ((v === 1) === roleDefault(role, k)) delete o[k];
  return o;
}

/**
 * Rules for editing someone's access (Officer Management):
 * - you need "om", you cannot edit yourself, nobody edits a Commander;
 * - the target's role must be one you're allowed to assign;
 * - you can only GRANT items you have yourself.
 */
export function checkAccessEdit(
  actor: { uid: string; role: string; overrides: unknown },
  target: { uid: string; role: string; overrides: unknown },
  next: Overrides,
  assignable: string[],
): string | null {
  if (!can(actor.role, actor.overrides, "om")) return "You don't have Officer Management access";
  if (actor.uid === target.uid) return "You can't edit your own access";
  if (target.role === "commander") return "The Commander always has full access";
  if (!hasTerminal(target.role)) return "Only Recruiter and above have terminal access";
  if (!assignable.includes(target.role)) return "Target outranks your authority";
  const before = cleanOverrides(target.overrides);
  for (const a of ACCESS) {
    if (a.locked) continue;
    const was = can(target.role, before, a.key);
    const will = can(target.role, next, a.key);
    if (!was && will && !can(actor.role, actor.overrides, a.key)) return `You can't grant "${a.label}" — you don't have it yourself`;
  }
  return null;
}

/**
 * Which access item a WRITE to a terminal collection needs.
 * null = no extra check beyond terminal sign-in (other rules may still apply).
 */
export function writeNeeds(top: string, docId: string, fields: Set<string>, values: Record<string, unknown> = {}): string[] | null {
  switch (top) {
    case "aars": return ["aar"];
    case "media": return ["media"];
    // Locking (locked: true) or unlocking (unlockedBy) needs "Lock Attendance"; normal saves send locked: false.
    case "attendance_events": return values.locked === true || fields.has("unlockedBy") ? ["lock"] : ["att"];
    case "attendance_history": return ["att"];
    case "projects": return ["proj"];
    case "notes": return ["notes"];
    case "community_events": return ["ev", "att"];
    case "info_posts": return ["info"];
    case "ticket_types": return ["tkrep", "set"];
    // Jobs for Cortana v2 (queued now, sent to Discord once Cortana v2 runs).
    case "bot_jobs": return ["ev", "send", "qu", "info", "modw", "modk", "tk", "net", "bot", "set"];
    // Command pages (Commander / Developer by default).
    case "unit_config": return ["set", "cmd_status"];
    case "fragos": return ["set", "cmd_sitrep"];
    case "comms_media": return ["web"];
    case "modlist_history": return ["set"];
    case "settings":
      if (docId === "unit_cards") return ["oob"];
      if (docId === "page_content") return ["web"];
      if (docId === "roster_meta") return ["roster"];
      if (docId === "role_access") return ["set"];
      if (["webhooks", "site", "discord", "audit", "cortana", "discord_role_map", "discord_sync"].includes(docId)) return ["set"];
      return null;
    default: return null;
  }
}

/** Roles allowed to delete audit entries (on top of "audit" access). */
export const AUDIT_DELETE_ROLES = new Set(["commander", "officer", "developer"]);

/** Which access item a READ needs (only for private collections). */
export function readNeeds(top: string): string | null {
  switch (top) {
    case "audit_log":
    case "audit_logs": return "audit";
    case "projects": return "proj";
    case "notes": return "notes";
    case "discord_messages": return "send";
    case "tickets": return "tk";
    case "mod_cases":
    case "mod_purges": return "modw";
    case "net_incidents": return "net";
    case "sync_log": return "pers";
    case "modlist_history": return "set"; // 12 Dec: Modlist history (Cortana writes it)
    default: return null;
  }
}
