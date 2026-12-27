import { test } from "node:test";
import assert from "node:assert/strict";
import { cleanLink, notesClash, remindWait, setDone, viewFor } from "./view-core.ts";

const p = {
  title: "Op", category: "Mod", status: "active", description: "SECRET-desc", cover: "SECRET-cover", deadline: "2027-01-01", ownerUid: "own",
  members: [
    { uid: "ed", role: "editor" as const, status: "active" as const, invitedBy: "own", atISO: "1" },
    { uid: "a", role: "viewer" as const, status: "pending" as const, invitedBy: "own", atISO: "2", message: "for a" },
    { uid: "b", role: "editor" as const, status: "pending" as const, invitedBy: "own", atISO: "3", message: "SECRET for b", seenISO: "SECRET-seen", remindedISO: "SECRET-rem" },
  ],
  tasks: ["SECRET-task"], images: ["SECRET-img"], comments: ["SECRET-comment"], activity: ["SECRET-act"], cls: "SECRET-cls", notes: "SECRET-notes", links: ["SECRET-link"], createdAtISO: "0", updatedAtISO: "9",
};
test("pending invite: only the invite itself, nothing private", () => {
  const v = viewFor(p, "a");
  assert.equal(v.title, "Op");
  assert.deepEqual(v.members, [p.members[1]]);
  assert.doesNotMatch(JSON.stringify(v), /SECRET/);
  assert.deepEqual([v.tasks, v.images, v.comments, v.activity], [[], [], [], []]);
});
test("not in the project: no members and nothing private", () => {
  const v = viewFor(p, "stranger");
  assert.deepEqual(v.members, []);
  assert.doesNotMatch(JSON.stringify(v), /SECRET/);
});
test("team member: full project, but not other people's invite messages", () => {
  const v = viewFor(p, "ed");
  assert.deepEqual(v.tasks, p.tasks);
  assert.equal(v.members.length, 3);
  assert.doesNotMatch(JSON.stringify(v.members), /SECRET|for a/);
});
test("owner sees everything", () => assert.deepEqual(viewFor(p, "own"), p));
test("one reminder per hour", () => {
  const t = Date.parse("2026-12-22T12:00:00Z");
  assert.equal(remindWait({ atISO: "2026-12-22T11:30:00Z" }, t), 30);
  assert.equal(remindWait({ atISO: "2026-12-22T09:00:00Z" }, t), 0);
  assert.equal(remindWait({ atISO: "2026-12-22T09:00:00Z", remindedISO: "2026-12-22T11:50:00Z" }, t), 50);
});
test("sub-tasks follow their main task, and an open sub-task keeps it open", () => {
  const k = (id: string, parent: string | null, done: boolean) => ({ id, parent, done, doneAtISO: done ? "old" : null as string | null });
  const l = [k("m", null, false), k("a", "m", true), k("b", "m", false), k("x", null, true)];
  setDone(l, "m", true, "now");
  assert.deepEqual(l.map((t) => t.done), [true, true, true, true]);
  assert.deepEqual([l[1]!.doneAtISO, l[2]!.doneAtISO], ["old", "now"]);
  setDone(l, "a", false, "now");
  assert.deepEqual(l.map((t) => t.done), [false, false, true, true]);
  assert.equal(l[0]!.doneAtISO, null);
});
test("notes: two people can't overwrite each other", () => {
  assert.equal(notesClash("a", "a", "b"), false);
  assert.equal(notesClash("new", "a", "b"), true);
  assert.equal(notesClash("b", "a", "b"), false);
  assert.equal(notesClash(undefined, "", "b"), false);
});

test("links: only normal web links are saved", () => {
  assert.equal(cleanLink("github.com/505th"), "https://github.com/505th");
  assert.equal(cleanLink("http://example.com/a?b=1"), "http://example.com/a?b=1");
  for (const bad of ["javascript:alert(1)", "data:text/html,x", "file:///c:/x", "https://me:pw@example.com", "localhost", "hello", ""]) assert.equal(cleanLink(bad), "", bad);
  assert.ok(!/["<>]/.test(cleanLink('https://example.com/"><img src=x>'))); // can't break out of href="…"
});
