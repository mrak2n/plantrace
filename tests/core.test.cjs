const test = require("node:test");
const assert = require("node:assert/strict");
const t = require("../frontend/core.js");
test("blank returns a useful retry, never a plan", () => {
  const r = t.extract(new Uint8Array(400 * 400).fill(255), 400, 400);
  assert.equal(r.status, "retry");
  assert.ok(r.message.length > 20);
  assert.deepEqual(r.segments, []);
});
test("diagonal belongs to closed outline", () => {
  const points = [
    [2, 2],
    [9, 2],
    [7, 7],
    [2, 7],
  ];
  const edges = points.map((a, i) => ({ a, b: points[(i + 1) % 4] }));
  assert.equal(t.outline(edges).length, 4);
  assert.deepEqual(t.outline(edges.slice(1)), []);
});
test("distance to finite segment clamps ends", () => {
  assert.equal(t.distance([6, 0], [0, 0], [3, 0]), 3);
});
