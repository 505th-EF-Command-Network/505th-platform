import { test } from "node:test";
import assert from "node:assert/strict";
import { cleanForm, cleanVersion, countsOf, emptyForm, lengthOf, linesOf, problem, sectionsOf, textsOf } from "./post-core.ts";

const f = (x = {}) => ({ ...emptyForm(), version: "2.26.0.0", ...x });

test("version: a leading v is dropped, other names stay", () => {
  for (const v of ["2.26.0.0", "v2.26.0.0", "V 2.26.0.0", " version 2.26.0.0 ", "v.2.26.0.0"]) assert.equal(cleanVersion(v), "2.26.0.0");
  assert.equal(cleanVersion("Vanguard 1"), "Vanguard 1");
});
test("changes: one per line, own bullets dropped, commas and bold text stay", () => {
  assert.deepEqual(linesOf("• NEW Boonies\r\n- M7, with magazine\n\n  * Flag\n**Bold** line"), ["NEW Boonies", "M7, with magazine", "Flag", "**Bold** line"]);
});
test("empty sections are left out of the card and the counts", () => {
  const x = f({ added: "a\nb", fixed: "c" });
  assert.deepEqual(sectionsOf(x).map((s) => s.name), ["Added", "Fixed"]);
  assert.equal(countsOf(x), "2 added · 1 fixed");
  assert.deepEqual(textsOf(x), ["## Version 2.26.0.0\n-# 2 added · 1 fixed", "### Added\n- a\n- b", "### Fixed\n- c"]);
});
test("problem: version, at least one change, field and whole-post limits", () => {
  assert.match(problem(f({ version: "", added: "a" })), /version/);
  assert.match(problem(f({ added: "  \n- \n" })), /at least one/);
  assert.match(problem(f({ added: "x".repeat(1001) })), /Added can have/);
  const full = "x".repeat(1000), big = f({ added: full, changed: full, fixed: full, removed: full });
  assert.ok(lengthOf(big) > 4000);
  assert.match(problem(big), /Too long/);
  assert.equal(problem(f({ added: "a" })), "");
});
test("cleanForm: bad input never throws", () => {
  assert.deepEqual(cleanForm(null), emptyForm());
  assert.equal(cleanForm({ version: 5, added: "a\r\nb " }).added, "a\nb");
});
