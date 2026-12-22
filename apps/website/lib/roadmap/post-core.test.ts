import { test } from "node:test";
import assert from "node:assert/strict";
import { tooLong, buildPinned, buildUpdate, byRoute, publicText, type PostPoint } from "./post-core.ts";

const p = (id: string, x: Partial<PostPoint> = {}): PostPoint => ({ id, title: id, when: "Jan", stage: "now", list: "sup", bullets: [], images: [], tease: true, pct: null, ...x });
const all = [p("App", { pct: 40, images: ["https://i.ibb.co/a.png"], bullets: [{ text: "Tools", done: true }, { text: "Release", done: false }] }), p("Old", { stage: "done" }), p("Secret", { list: "surprise", stage: "later", images: ["https://i.ibb.co/s.png"] }), p("Hidden", { list: "staff" })];

test("update: only supporters points, even when a hidden id is asked for", () => {
  const e = buildUpdate(all, ["Secret", "Hidden", "App", "Old"], "Hi");
  assert.equal(e.description, "Hi\n\n__Working on now__\n• **App**: 40% done · Jan\n\n__Finished__\n• **Old**");
  assert.equal(e.image, "https://i.ibb.co/a.png");
  assert.equal(buildUpdate(all, ["Secret"], "Hi").image, "");
});
test("pinned: bullets, surprise only as a number, never its name or picture", () => {
  const e = buildPinned(all);
  assert.ok(e.description.includes("✓ Tools") && e.description.includes("– Release") && e.description.includes("1 surprise is coming"));
  assert.ok(!/Secret|Hidden/.test(JSON.stringify(e)));
  assert.ok(!buildPinned([p("Secret", { list: "surprise", tease: false })]).description.includes("surprise"));
});
test("names can't ping or format, long lists stay under Discord's limit", () => {
  assert.ok(!/@everyone|<@&/.test(buildPinned([p("@everyone <@&123> **x**")]).description));
  assert.ok(buildPinned(Array.from({ length: 100 }, (_, i) => p("Point " + i + "x".repeat(70)))).description.length <= 4000);
  const many = Array.from({ length: 60 }, (_, i) => p("P" + i, { title: "x".repeat(80) }));
  assert.equal(tooLong(buildUpdate(many, many.map((x) => x.id), "Hi")), true);
  assert.equal(tooLong(buildUpdate(many, ["P1"], "Hi")), false);
  assert.equal(buildUpdate(all, ["App"], "a *b* https://x.y/a_b_c\nc").description.split("\n\n")[0], "a \\*b\\* https://x.y/a_b_c\nc");
});
test("order and change check", () => {
  assert.deepEqual([{ stage: "later", order: 0 }, { stage: "done", order: 5 }, { stage: "done", order: 2 }].sort(byRoute as never).map((x) => x.order), [2, 5, 0]);
  assert.notEqual(publicText(p("a")), publicText(p("a", { pct: 1 })));
  assert.equal(publicText(p("a")), publicText(p("a", { tease: false })));
});
