import { test } from "node:test";
import assert from "node:assert/strict";
import { heldSummary, hidden, inQuiet, kindOf, linkOf } from "./push-core.ts";

test("events decide the kind; old alerts still work by their words", () => {
  assert.equal(kindOf("project", "👥 Project invite", "project.invited"), "invite");
  assert.equal(kindOf("note", "SSgt K. Kain shared a note with you", "note.shared"), "invite");
  assert.equal(kindOf("project", "💬 You were tagged", "project.mentioned"), "tag");
  assert.equal(kindOf("project", "☑ Task for you", "project.assigned"), "project");
  assert.equal(kindOf("project", "☑ Task for you"), "project");
  assert.equal(kindOf("note", "⏰ Reminder: Fix the project"), "note");
  assert.equal(kindOf("message", "Hi"), "message");
});
test("quiet time uses the person's own time zone", () => {
  const at = new Date("2026-12-22T01:00:00Z"); // 01:00 UK · 17:00 PST
  assert.equal(inQuiet({ quiet: "night" }, "Europe/London", at), true);
  assert.equal(inQuiet({ quiet: "night" }, "America/Los_Angeles", at), false);
  assert.equal(inQuiet({ quiet: "night" }, "America/Los_Angeles", new Date("2026-12-22T08:00:00Z")), true); // 00:00 PST
  assert.equal(inQuiet({ quiet: "night" }, "", at), true); // no zone known → UK
  assert.equal(inQuiet({ quiet: "night" }, "Not/AZone", at), true);
  assert.equal(inQuiet({ quiet: "custom", from: "16:00", to: "18:00" }, "America/Los_Angeles", at), true);
  assert.equal(inQuiet({ quiet: "off" }, "Europe/London", at), false);
});
test("links open the exact project or note, and ignore bad ids", () => {
  assert.equal(linkOf("invite", { projectId: "abc123" }), "/terminal#panel-projects/abc123");
  assert.equal(linkOf("invite", { noteId: "n1" }), "/terminal#panel-notes/n1");
  assert.equal(linkOf("project", { projectId: "../x" }), "/terminal#panel-projects");
  assert.equal(linkOf("bct", {}), "/terminal#panel-register");
});
test("hidden text gives no details", () => {
  assert.equal(hidden("invite")?.title, "New invite");
  assert.equal(hidden("op"), null);
});
test("quiet time ends: one message", () => {
  assert.deepEqual(heldSummary(["a", "b", "c", "d"], true), { title: "4 alerts from your quiet time", body: "a\nb\nc\n+ 1 more" });
  assert.deepEqual(heldSummary(["secret"], false), { title: "1 alert from your quiet time", body: "Open the 505th app to read them." });
});
