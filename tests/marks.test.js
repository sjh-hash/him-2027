import test from "node:test";
import assert from "node:assert/strict";
import { mergeMarks } from "../netlify/functions/_lib.js";

test("verse marks preserve independent bookmarks and newer removals", () => {
  const initial = mergeMarks(null, {
    "0:1:1": { color: "pink", bookmark: true, at: 1, text: "not stored" },
    "42:3:16": { color: "green", at: 1 },
    "invalid": { color: "red", at: 1 }
  });
  assert.deepEqual(Object.keys(initial), ["0:1:1", "42:3:16"]);
  assert.deepEqual(initial["0:1:1"], { color: "pink", bookmark: true, at: 1 });
  const cleared = mergeMarks(initial, { "0:1:1": { bookmark: true, at: 2 } });
  assert.deepEqual(cleared["0:1:1"], { color: "", bookmark: true, at: 2 });
  const removed = mergeMarks(cleared, { "0:1:1": { at: 3 } });
  assert.deepEqual(mergeMarks(removed, initial), removed);
  assert.deepEqual(mergeMarks(initial, undefined), initial);
});
