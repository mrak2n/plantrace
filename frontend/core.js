/* Pure pixel-to-segment pipeline shared by browser and evaluation. */
const Trace = (() => {
  const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  const key = (p) => p.join(",");
  function distance(p, a, b) {
    const x = b[0] - a[0],
      y = b[1] - a[1];
    const t = Math.max(
      0,
      Math.min(
        1,
        ((p[0] - a[0]) * x + (p[1] - a[1]) * y) / (x * x + y * y || 1),
      ),
    );
    return dist(p, [a[0] + x * t, a[1] + y * t]);
  }
  function simplify(points, eps) {
    const a = points[0],
      b = points.at(-1);
    let far = eps,
      cut = 0;
    for (let i = 1; i < points.length - 1; i++) {
      const d = distance(points[i], a, b);
      if (d > far) {
        far = d;
        cut = i;
      }
    }
    if (!cut) return [a, b];
    return simplify(points.slice(0, cut + 1), eps)
      .slice(0, -1)
      .concat(simplify(points.slice(cut), eps));
  }

  // Reject thin annotations before thinning. Keep the unfiltered mask for opening symbols.
  function erode(ink, w, h, r) {
    const s = w + 1,
      sum = new Int32Array(s * (h + 1)),
      out = new Uint8Array(w * h);
    for (let y = 0; y < h; y++) {
      let row = 0;
      for (let x = 0; x < w; x++) {
        row += ink[y * w + x];
        sum[(y + 1) * s + x + 1] = sum[y * s + x + 1] + row;
      }
    }
    for (let y = r; y < h - r; y++)
      for (let x = r; x < w - r; x++) {
        const a = (y - r) * s + x - r,
          b = (y + r + 1) * s + x - r,
          n = 2 * r + 1;
        out[y * w + x] =
          sum[b + n] - sum[b] - sum[a + n] + sum[a] === n * n ? 1 : 0;
      }
    return out;
  }

  // Zhang–Suen: only discard boundary pixels that preserve connectivity.
  function thin(m, w) {
    let active = [];
    for (let i = 0; i < m.length; i++) if (m[i]) active.push(i);
    const offsets = [-w, 1 - w, 1, 1 + w, w, w - 1, -1, -1 - w];
    for (let pass = 0; pass < 96; pass++) {
      let changed = 0;
      for (const odd of [false, true]) {
        const gone = [];
        for (const i of active) {
          const n = offsets.map((d) => m[i + d]);
          let count = 0,
            runs = 0;
          for (let j = 0; j < 8; j++) {
            count += n[j];
            runs += !n[j] && n[(j + 1) % 8] ? 1 : 0;
          }
          if (count < 2 || count > 6 || runs !== 1) continue;
          const [a, , b, , c, , d] = n;
          if (odd ? a * b * d || a * c * d : a * b * c || b * c * d) continue;
          gone.push(i);
        }
        changed += gone.length;
        for (const i of gone) m[i] = 0;
        active = active.filter((i) => m[i]);
      }
      if (!changed) break;
    }
    return active;
  }

  function graph(m, w, scale) {
    const active = thin(m, w),
      xy = (i) => [i % w, Math.floor(i / w)];
    if (active.length > 30000) return [];
    const adj = new Map();
    for (const i of active) {
      const ids = [];
      for (let y = -1; y <= 1; y++)
        for (let x = -1; x <= 1; x++) {
          if ((!x && !y) || !m[i + x + w * y]) continue;
          if (x && y && (m[i + x] || m[i + w * y])) continue;
          ids.push(i + x + w * y);
        }
      adj.set(i, ids);
    }
    const seen = new Set(),
      lines = [];
    const edge = (a, b) => (a < b ? a + ":" + b : b + ":" + a);
    function walk(start, next) {
      if (seen.has(edge(start, next))) return;
      const path = [xy(start)];
      let i = start,
        j = next;
      while (!seen.has(edge(i, j))) {
        seen.add(edge(i, j));
        path.push(xy(j));
        const nn = adj.get(j);
        if (nn.length !== 2) break;
        [i, j] = [j, nn[0] === i ? nn[1] : nn[0]];
      }
      const pts = simplify(path, 4.7 * scale);
      for (let k = 1; k < pts.length; k++)
        lines.push({ kind: "wall", a: pts[k - 1], b: pts[k] });
    }
    for (const [i, n] of adj) if (n.length !== 2) for (const j of n) walk(i, j);
    for (const [i, n] of adj) for (const j of n) walk(i, j); // isolated loops
    if (lines.length > 1500) return [];
    const anchors = [];
    function snap(p) {
      const q = anchors.find((v) => dist(v, p) < 9 * scale);
      if (q) return q;
      anchors.push(p);
      return p;
    }
    const out = lines
      .filter((l) => dist(l.a, l.b) > 17 * scale)
      .map((l) => ({ ...l, a: snap(l.a), b: snap(l.b) }));
    for (const l of out)
      for (const k of [0, 1]) {
        if (Math.abs(l.a[k] - l.b[k]) <= 5 * scale) l.b[k] = l.a[k];
      }
    return out.filter((l) => dist(l.a, l.b) > 0);
  }

  function openings(lines, mask, w, h, s) {
    const read = (x, y) =>
      x >= 0 &&
      y >= 0 &&
      x < w - 1 &&
      y < h - 1 &&
      mask[Math.round(x) + Math.round(y) * w];
    const tips = lines
      .flatMap(({ a, b }) => [
        { p: a, q: b },
        { p: b, q: a },
      ])
      .filter(
        ({ p }) =>
          lines.filter((l) => key(l.a) === key(p) || key(l.b) === key(p))
            .length === 1,
      );
    const result = [],
      used = new Set();
    function symbol(a, b) {
      const len = dist(a, b),
        u = (b[0] - a[0]) / len,
        v = (b[1] - a[1]) / len;
      const sample = (t, n) => read(a[0] + u * t - v * n, a[1] + v * t + u * n);
      const scores = (f) =>
        Array.from({ length: 19 }, (_, i) => f(0.15 + (0.7 * i) / 18)).filter(
          Boolean,
        ).length;
      let bands = 0,
        on = false;
      for (let k = -Math.ceil(9 * s); k <= 9 * s; k++) {
        const ok = scores((t) => sample(t * len, k)) >= 16;
        if (ok && !on) bands++;
        on = ok;
      }
      if (bands === 2) return { kind: "window", a, b };
      for (const side of [-1, 1]) {
        for (let shift = -Math.ceil(6 * s); shift <= 6 * s; shift++) {
          const leaf = scores((t) => sample(shift, side * t * len));
          if (leaf < 15) continue;
          const radius = len - 2 * shift;
          const arc = scores((t) => {
            const angle = (t * Math.PI) / 2;
            for (let d = -Math.ceil(4 * s); d <= 4 * s; d++) {
              if (
                sample(
                  shift + (radius + d) * Math.cos(angle),
                  side * (radius + d) * Math.sin(angle),
                )
              )
                return true;
            }
            return false;
          });
          if (arc >= 13) return { kind: "door", a, b, swing: side };
        }
      }
      return null;
    }
    for (const x of tips)
      for (const y of tips) {
        if (x === y || used.has(x) || used.has(y)) continue;
        const a = x.p,
          b = y.p,
          d = dist(a, b);
        if (d < 34 * s || d > 200 * s) continue;
        const facing = (p, q, r) =>
          ((p[0] - q[0]) * (r[0] - p[0]) + (p[1] - q[1]) * (r[1] - p[1])) /
            dist(p, q) /
            d >
          0.992;
        if (!facing(a, x.q, b) || !facing(b, y.q, a)) continue;
        const candidate = symbol(a, b) || symbol(b, a);
        if (candidate) {
          result.push(candidate);
          used.add(x);
          used.add(y);
        }
      }
    return result;
  }

  // Traverse directed edges. With y down, the outside face has negative signed area.
  function outline(segments) {
    const adj = new Map();
    for (const { a, b } of segments)
      for (const [p, q] of [
        [a, b],
        [b, a],
      ]) {
        if (!adj.has(key(p))) adj.set(key(p), []);
        adj.get(key(p)).push(q);
      }
    const visited = new Set();
    let best = [],
      max = 0;
    for (const { a, b } of segments)
      for (const start of [
        [a, b],
        [b, a],
      ]) {
        let [p, q] = start,
          area = 0;
        const ring = [];
        const edge = () => key(p) + ">" + key(q);
        while (!visited.has(edge())) {
          visited.add(edge());
          ring.push(p);
          area += p[0] * q[1] - q[0] * p[1];
          const n = adj.get(key(q));
          const angle = (v) => Math.atan2(v[1] - q[1], v[0] - q[0]);
          n.sort((x, y) => angle(x) - angle(y));
          const idx = n.findIndex((v) => key(v) === key(p));
          [p, q] = [q, n[(idx + n.length - 1) % n.length]];
        }
        if (
          -area > max &&
          key(p) === key(start[0]) &&
          key(q) === key(start[1])
        ) {
          max = -area;
          best = ring;
        }
      }
    // Remove dead-end excursions from the face.
    let changed = true;
    while (changed && best.length > 2) {
      changed = false;
      for (let i = 0; i < best.length; i++)
        if (key(best[i]) === key(best[(i + 2) % best.length])) {
          best = best.slice(i).concat(best.slice(0, i)).slice(2);
          changed = true;
          break;
        }
    }
    return best;
  }

  function extract(gray, w, h, axisOnly = false) {
    const retry = (message) => ({
      status: "retry",
      message,
      width: w,
      height: h,
      segments: [],
      labels: [],
      outline: [],
    });
    if (w < 180 || h < 160 || w * h > 1600000 || gray.length !== w * h)
      return retry(
        "План слишком мал или имеет неподходящий размер. Загрузите более крупный фрагмент с полями.",
      );
    const hist = new Uint32Array(256);
    for (const p of gray) hist[p]++;
    const quantile = (q) => {
      let n = 0;
      for (let i = 0; i < 256; i++) {
        n += hist[i];
        if (n >= q * w * h) return i;
      }
      return 255;
    };
    const hi = quantile(0.85),
      lo = hi - quantile(0.015) >= 48 ? quantile(0.015) : quantile(0.005);
    if (hi - lo < 48)
      return retry(
        "Линии почти не видны. Усильте контраст или переснимите лист при ровном освещении.",
      );
    const ink = Uint8Array.from(gray, (p) =>
      p < lo + 0.5 * (hi - lo) ? 1 : 0,
    );
    let count = 0,
      border = 0;
    // A clipped stroke makes a run along the edge. Isolated dust specks do not.
    function edgeRun(start, step, n) {
      let run = 0;
      for (let j = 0; j < n; j++) {
        run = ink[start + step * j] ? run + 1 : 0;
        border = Math.max(border, run);
      }
    }
    edgeRun(0, 1, w);
    edgeRun((h - 1) * w, 1, w);
    edgeRun(0, w, h);
    edgeRun(w - 1, w, h);
    for (let i = 0; i < ink.length; i++)
      if (ink[i]) {
        count++;
      }
    if (count > w * h * 0.35 || border > 12)
      return retry(
        "Проверьте фон и края. Оставьте одну квартиру целиком с белыми полями.",
      );
    const s = Math.max(0.55, Math.max(w, h) / 720);
    let walls = graph(erode(ink, w, h, Math.max(1, Math.round(2 * s))), w, s);
    // A neat but thin isolated outline can disappear under erosion.
    // Accept this fallback only for one closed ring. Never infer openings here.
    let thinRing = false;
    if (walls.length < 3 && count < w * h * 0.035 && border === 0) {
      const simple = graph(ink.slice(), w, s);
      const ring = outline(simple);
      if (
        ring.length >= 3 &&
        ring.length === simple.length &&
        ring.length <= 24 &&
        new Set(ring.map(key)).size === ring.length &&
        Math.abs(
          ring.reduce((sum, p, i) => {
            const q = ring[(i + 1) % ring.length];
            return sum + p[0] * q[1] - p[1] * q[0];
          }, 0),
        ) >
          w * h * 0.15
      ) {
        // A loop may start midway along a straight edge. Remove that artificial vertex.
        let removed = true;
        while (removed && ring.length > 3) {
          removed = false;
          for (let i = 0; i < ring.length; i++) {
            if (
              distance(
                ring[i],
                ring[(i + ring.length - 1) % ring.length],
                ring[(i + 1) % ring.length],
              ) <=
              4 * s
            ) {
              ring.splice(i, 1);
              removed = true;
              break;
            }
          }
        }
        walls = ring.map((a, i) => ({
          kind: "wall",
          a,
          b: ring[(i + 1) % ring.length],
        }));
        for (const l of walls)
          for (const k of [0, 1])
            if (Math.abs(l.a[k] - l.b[k]) <= 3 * s) l.b[k] = l.a[k];
        thinRing = true;
      }
    }
    if (axisOnly)
      walls = walls.filter(
        ({ a, b }) =>
          Math.min(Math.abs(a[0] - b[0]), Math.abs(a[1] - b[1])) < 4 * s,
      );
    if (walls.length < 3 || walls.length > 160)
      return retry(
        "Не удалось выделить стены. Обрежьте лишние детали или загрузите более чёткий скан.",
      );
    const segments = walls.concat(
        thinRing ? [] : openings(walls, ink, w, h, s),
      ),
      ring = outline(segments);
    if (!ring.length)
      return retry(
        "Нет замкнутого контура. Проверьте разрывы и повторите загрузку с более ясными границами.",
      );
    return {
      status: "review",
      message:
        "Сверьте границу квартиры, проёмы и диагонали. Удалите общие зоны.",
      width: w,
      height: h,
      segments,
      labels: [],
      outline: ring,
    };
  }
  return { extract, distance, dist, outline };
})();
if (typeof module !== "undefined") module.exports = Trace;
