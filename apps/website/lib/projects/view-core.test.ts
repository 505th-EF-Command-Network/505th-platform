import { test } from "node:test";
import assert from "node:assert/strict";
import { remindWait, viewFor } from "./view-core.ts";

const p = {
  title: "Op", category: "Mod", status: "active", description: "SECRET-desc", cover: "SECRET-cover", deadline: "2027-01-01", ownerUid: "own",
  members: [
    { uid: "ed", role: "editor" as const, status: "active" as const, invitedBy: "own", atISO: "1" },
    { uid: "a", role: "viewer" as const, status: "pending" as const, invitedBy: "own", atISO: "2", message: "for a" },
    { uid: "b", role: "editor" as const, status: "pending" as const, invitedBy: "own", atISO: "3", message: "SECRET for b", seenISO: "SECRET-seen", remindedISO: "SECRET-rem" },
  ],
  tasks: ["SECRET-task"], images: ["SECRET-img"], comments: ["SECRET-comment"], activity: ["SECRET-act"], createdAtISO: "0", updatedAtISO: "9",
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
