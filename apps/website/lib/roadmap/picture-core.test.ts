import { test } from "node:test";
import assert from "node:assert/strict";
import { buildPicture, fromProject, inWords, pictureYear, quarterOf, type PicPoint } from "./picture-core.ts";

const T = (done: number, all: number, subs = 0) => [...Array.from({ length: all }, (_, i) => ({ done: i < done, parent: null })), ...Array.from({ length: subs }, () => ({ done: false, parent: "a" }))];
const p = (title: string, x: Partial<PicPoint> = {}): PicPoint => ({ title, when: "Q1 2027", stage: "now", list: "all", tease: true, proj: null, ...x });
const now = "2026-12-27";

test("quarters: months, quarters and dates count, other words don't", () => {
  assert.deepEqual([quarterOf("Mar 2027"), quarterOf("october 2026"), quarterOf("Q2 2027"), quarterOf("2027-09-30")], [{ y: 2027, q: 1 }, { y: 2026, q: 4 }, { y: 2027, q: 2 }, { y: 2027, q: 3 }]);
  for (const w of ["", "Jan", "Spring 2027", "Q5 2027", "2027-13-01", "soon"]) assert.equal(quarterOf(w), null, w);
  assert.deepEqual([pictureYear("2026-11-30"), pictureYear("2026-12-01"), pictureYear("2027-01-01")], [2026, 2027, 2027]);
});
test("a linked project fills stage and date, a private one fills nothing", () => {
  const a = { stage: "later" as const, when: "Spring" };
  assert.deepEqual(fromProject(a, { status: "active", deadline: "2027-03-31" }), { stage: "now", when: "Mar 2027", off: false });
  assert.deepEqual(fromProject(a, { status: "hold", deadline: "" }), { stage: "later", when: "Spring", off: false });
  assert.deepEqual(fromProject(a, { status: "active", deadline: "2027-03-31", privacy: "private" }), { ...a, off: false });
  assert.deepEqual(fromProject(a, null), { ...a, off: false });
  assert.equal(fromProject(a, { status: "cancel" }).off, true);
  assert.deepEqual(fromProject(a, { status: "cancel", deadline: "2027-03-31", privacy: "private" }), { ...a, off: true });
});
test("the public picture never names what is not for everyone", () => {
  const proj = { category: "Operations", status: "active", tasks: T(1, 2) };
  const l = [p("Open"), p("PatreonX", { list: "sup", proj }), p("SurpriseX", { list: "surprise", proj }), p("StaffX", { list: "staff", proj }), p("HiddenX", { list: "surprise", tease: false })];
  const a = JSON.stringify(buildPicture(l, "public", 2027, now)), b = buildPicture(l, "patreon", 2027, now), bs = JSON.stringify(b);
  assert.ok(a.includes("Open") && a.includes("2 secret projects") && a.includes("DATE HIDDEN") && !/PatreonX|SurpriseX|StaffX|HiddenX|Operations/.test(a));
  assert.ok(bs.includes("PatreonX (Q1 2027)") && bs.includes("+ 1 surprise coming") && bs.includes("Operations") && !/SurpriseX|StaffX|HiddenX/.test(bs));
  assert.equal(b.rows.length, 1);
  assert.ok(!/PatreonX|SurpriseX|StaffX|HiddenX/.test(inWords(buildPicture(l, "public", 2027, now))) && inWords(b).includes("Operations: 50% done, in progress"));
  const when = (...w: string[]) => buildPicture(w.map((x) => p("S", { list: "sup", when: x })), "public", 2027, now).secret.when;
  assert.deepEqual([when(), when("Q2 2028"), when("Q2 2028", ""), when("Q2 2027")], ["Q1 2028+", "Q1 2028+", "DATE HIDDEN", "DATE HIDDEN"]);
});
test("one row per type: open projects together, main tasks only, active wins", () => {
  const P = (status: string, done: number, all: number, category = "Hub") => p("x", { proj: { category, status, tasks: T(done, all, 5) } });
  const r = buildPicture([P("active", 1, 4), P("planning", 0, 4), P("done", 9, 9), P("hold", 3, 4, "Weapons"), { ...P("cancel", 1, 1, "Zeus"), off: true }, P("active", 0, 0, "Mod")], "public", 2027, now).rows;
  assert.deepEqual(r.map((x) => [x.type, x.pct, x.status]), [["Weapons", 75, "hold"], ["Hub", 13, "now"], ["Mod", 0, "now"]]);
});
test("more than 12 types: the picture says so", () => {
  const r = buildPicture(Array.from({ length: 14 }, (_, i) => p("x", { proj: { category: `Type ${i}`, status: "active", tasks: [] } })), "public", 2027, now);
  assert.deepEqual([r.rows.length, r.more], [12, 2]);
});
test("an earlier year shows what was finished then", () => {
  const P = (when: string, status = "done") => p("Old", { when, stage: "done", proj: { category: "Website", status, tasks: [] } });
  const r = buildPicture([P("Mar 2025"), P("Dec 2025"), P("Jan 2026"), P("Jun 2025", "active")], "public", 2025, now);
  assert.deepEqual(r.rows, [{ type: "Website", info: "2 projects finished", pct: 100, status: "done" }]);
  assert.deepEqual(r.quarters.map((q) => q.items.length), [1, 1, 0, 1]);
  const y = (today: string) => buildPicture([P("Mar 2026"), P("Mar 2026", "active")], "public", 2026, today).rows.map((x) => x.status);
  assert.deepEqual([y("2026-11-30"), y("2026-12-27")], [["now"], ["done"]]); // from December on, the year counts as finished
});
test("4 lines per quarter, done first, only letters the fonts have", () => {
  const q = buildPicture([p("Plan", { stage: "next" }), p("🚀 Done → “ok”", { stage: "done" }), p("A"), p("B"), p("C"), p("D")], "public", 2027, now).quarters[0]!;
  assert.deepEqual(q.items.map((x) => x.text), ['Done - "ok"', "A", "B", "3 more"]);
});
