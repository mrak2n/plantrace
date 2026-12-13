const fs = require("node:fs");
const { extract, dist, distance } = require("../frontend/core.js");
const cases = JSON.parse(fs.readFileSync(0, "utf8"));
const cover = (from, to) => {
  let hit = 0,
    n = 0;
  for (const { kind, a, b } of from) {
    const steps = Math.ceil(dist(a, b) / 3);
    for (let i = 0; i <= steps; i++) {
      const p = a.map((x, j) => x + ((b[j] - x) * i) / steps);
      n++;
      if (to.some((l) => l.kind === kind && distance(p, l.a, l.b) <= 10)) hit++;
    }
  }
  return n ? hit / n : to.length ? 0 : 1;
};
const exactOpen = (a, b) =>
  a.length === b.length &&
  a.every(
    (x) =>
      b.filter(
        (y) =>
          x.kind === y.kind &&
          Math.min(
            Math.max(dist(x.a, y.a), dist(x.b, y.b)),
            Math.max(dist(x.a, y.b), dist(x.b, y.a)),
          ) <= 10,
      ).length === 1,
  );
let fail = false;
for (const c of cases)
  for (const axis of [false, true]) {
    const buf = Buffer.from(c.pixels, "base64");
    const run = () => extract(buf, c.width, c.height, axis);
    const out = run(),
      timings = [];
    for (let i = 0; i < 7; i++) {
      const start = performance.now();
      run();
      timings.push(performance.now() - start);
    }
    const ms = +timings.sort((a, b) => a - b)[3].toFixed(2);
    const p = cover(out.segments, c.segments),
      r = cover(c.segments, out.segments);
    const op = (x) => x.segments.filter((l) => l.kind !== "wall");
    const diag = out.segments.some(
      ({ a, b }) => Math.min(Math.abs(a[0] - b[0]), Math.abs(a[1] - b[1])) > 10,
    );
    const pass =
      c.status === out.status &&
      !!out.message &&
      p === 1 &&
      r === 1 &&
      diag === c.diagonal &&
      exactOpen(op(out), op(c)) &&
      exactOpen(op(c), op(out)) &&
      !out.labels.length &&
      (out.status === "retry" ? !out.segments.length : out.outline.length >= 3);
    console.log(
      JSON.stringify({
        id: c.id,
        method: axis ? "axis" : "free",
        pass,
        ms,
        p: +p.toFixed(4),
        r: +r.toFixed(4),
        diag,
        out,
      }),
    );
    if (
      !axis &&
      ((["S01", "S03", "S04", "S05", "S06", "S10"].includes(c.id) && !pass) ||
        (c.diagonal && !diag) ||
        (c.status === "retry" && out.status !== "retry"))
    )
      fail = true;
  }
if (fail) process.exitCode = 1;
