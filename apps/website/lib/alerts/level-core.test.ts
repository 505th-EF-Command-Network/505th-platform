import { test } from "node:test";
import assert from "node:assert/strict";
import { levelOf, sortAlerts, type AlertItem } from "./level-core.ts";

const a = (id: string, type: string, event: string, title: string, at: string, projectId = ""): AlertItem => ({ id, type, event, title, body: "", read: false, at, projectId, noteId: "", convId: "" });

test("levels", () => {
  assert.equal(levelOf(a("1", "project", "project.assigned", "☑ Task for you", "1")), "you");
  assert.equal(levelOf(a("1", "message", "", "Kain sent you a message", "1")), "you");
  assert.equal(levelOf(a("1", "note", "note.shared", "Kain shared a note with you", "1")), "you");
  assert.equal(levelOf(a("1", "promotion", "", "You were promoted", "1")), "you");
  assert.equal(levelOf(a("1", "staff_online", "", "🖥 Kain opened the Hub", "1")), "fyi");
  assert.equal(levelOf(a("1", "project", "project.joined", "✓ Invite accepted", "1")), "you");
  assert.equal(levelOf(a("1", "event", "", "Operation moved", "1")), "you");
  assert.equal(levelOf(a("1", "network", "", "Cortana is offline", "1")), "fyi");
});
test("good to know is joined by kind, newest first; waiting invites are left out", () => {
  const r = sortAlerts([
    a("s1", "staff_online", "", "🖥 A opened the Hub", "2026-12-22T10"), a("s2", "staff_online", "", "🖥 B opened the Hub", "2026-12-22T12"),
    a("n", "project", "project.declined", "✕ Invite declined", "2026-12-22T11"),
    a("i1", "project", "project.invited", "👥 Project invite", "2026-12-22T09", "p1"), a("i2", "project", "project.invited", "👥 Project invite", "2026-12-22T08", "p2"),
    a("t", "project", "project.assigned", "☑ Task", "2026-12-22T13", "p1"),
  ], new Set(["p1"]));
  assert.deepEqual(r.you.map((x) => x.id), ["t", "n", "i2"]);
  assert.deepEqual(r.fyi.map((g) => [g.key, g.title, g.items.map((x) => x.id)]), [["staff", "Staff came online 2 times", ["s2", "s1"]]]);
});
