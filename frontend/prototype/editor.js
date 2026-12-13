"use strict";
const $ = (id) => document.getElementById(id);
const svg = $("drawing"),
  ns = "http://www.w3.org/2000/svg";
const pointEqual = (a, b) => a[0] === b[0] && a[1] === b[1];
let model = null,
  selection = null,
  tool = "select",
  start = null,
  drag = null,
  undo = [],
  generation = 0;
let edits = 0,
  names = 0,
  sourceURL = null;
function node(parent, tag, attrs, text) {
  const n = document.createElementNS(ns, tag);
  for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
  if (text !== undefined) n.textContent = text;
  parent.append(n);
  return n;
}
function render(target, interactive) {
  target.replaceChildren();
  const { width: w, height: h, segments, labels } = model,
    scale = Math.max(w, h) / 720;
  target.setAttribute("viewBox", "0 0 " + w + " " + h);
  node(target, "rect", { width: w, height: h, fill: "#fff" });
  const ring = Trace.outline(segments);
  if (ring.length)
    node(target, "polygon", { points: ring.join(" "), fill: "#f0f7f3" });
  function line(a, b, color, weight, style = {}) {
    node(target, "line", {
      x1: a[0],
      y1: a[1],
      x2: b[0],
      y2: b[1],
      stroke: color,
      "stroke-width": weight * scale,
      "stroke-linecap": "round",
      ...style,
    });
  }
  for (const [i, l] of segments.entries()) {
    if (interactive && selection?.type === "segments" && selection.i === i)
      line(l.a, l.b, "#f1bc72", 23);
    if (l.kind === "wall") line(l.a, l.b, "#1c3435", 12);
    if (l.kind === "window") {
      line(l.a, l.b, "#147b82", 9);
      line(l.a, l.b, "white", 3);
    }
    if (l.kind === "door" && l.swing) {
      const [x, y] = l.a,
        [u, v] = l.b,
        r = Trace.dist(l.a, l.b);
      const tip = [x - l.swing * (v - y), y + l.swing * (u - x)];
      line(l.a, tip, "#355255", 4);
      node(target, "path", {
        d: ["M", u, v, "A", r, r, 0, 0, l.swing > 0 ? 1 : 0, ...tip].join(" "),
        fill: "none",
        stroke: "#607b78",
        "stroke-width": 2 * scale,
      });
      if (interactive) line(l.a, l.b, "transparent", 12);
    } else if (l.kind === "door")
      line(l.a, l.b, "#a16a31", 3, {
        "stroke-dasharray": 6 * scale + " " + 6 * scale,
      });
  }
  labels.forEach((v, i) =>
    node(
      target,
      "text",
      {
        x: v.at[0],
        y: v.at[1],
        "text-anchor": "middle",
        "dominant-baseline": "central",
        "font-family": "Arial, sans-serif",
        "font-size": 24 * scale,
        fill:
          interactive && selection?.type === "labels" && selection.i === i
            ? "#ad5916"
            : "#183532",
      },
      v.text,
    ),
  );
  if (interactive) {
    const l = selection?.type === "segments" ? segments[selection.i] : null;
    for (const p of l ? [l.a, l.b] : start ? [start] : [])
      node(target, "circle", {
        cx: p[0],
        cy: p[1],
        r: 9 * scale,
        fill: "white",
        stroke: "#c96a21",
        "stroke-width": 3 * scale,
      });
  }
}
function refresh() {
  if (!model) return;
  model.outline = Trace.outline(model.segments);
  render(svg, true);
  $("undo").disabled = !undo.length;
  $("remove").disabled = !selection;
  $("png").disabled =
    !$("reviewed").checked || !model.segments.length || !model.outline.length;
  $("state").textContent = $("png").disabled
    ? "На сверке"
    : "Проверено вручную";
  const n = (k) => model.segments.filter((s) => s.kind === k).length;
  $("stats").textContent =
    "Стеновых отрезков " +
    n("wall") +
    "   ·   Дверей " +
    n("door") +
    "   ·   Окон " +
    n("window") +
    "   ·   Подписей " +
    model.labels.length;
  $("measure").textContent =
    "Обработка " +
    model.ms +
    " мс   ·   Правок геометрии " +
    edits +
    "   ·   Правок подписей " +
    names;
  document
    .querySelectorAll("[data-tool]")
    .forEach((b) => b.classList.toggle("active", tool === b.dataset.tool));
  $("label").classList.toggle("active", tool === "label");
  $("hint").textContent = !model.outline.length
    ? "Замкните контур перед экспортом. Привяжите концы к соседним узлам."
    : tool === "label"
      ? "Нажмите в комнате, чтобы поставить подпись."
      : tool !== "select"
        ? start
          ? "Укажите конец отрезка."
          : "Укажите две точки. Для проёма на стене выберите обе точки на одном отрезке."
        : selection?.type === "labels"
          ? "Перетащите подпись или удалите её и введите новую."
          : selection
            ? "Тяните за круг, чтобы сдвинуть узел. Удалите лишний отрезок кнопкой «Удалить»."
            : "Выберите линию для правки. Двойная линия обозначает окно, дуга или пунктир — дверь. Для выбора двери нажмите в просвете. Проверьте, не попала ли в контур общая зона.";
}
function mode(t) {
  tool = t;
  start = null;
  selection = null;
  refresh();
}
function remember() {
  undo.push({ model: structuredClone(model), edits, names });
  if (undo.length > 80) undo.shift();
  $("reviewed").checked = false;
}
function position(e) {
  const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(
    svg.getScreenCTM().inverse(),
  );
  return [
    Math.max(0, Math.min(model.width, Math.round(p.x))),
    Math.max(0, Math.min(model.height, Math.round(p.y))),
  ];
}
const radius = () => Math.max(model.width, model.height) * 0.023;
function drawnPoint(p) {
  const q = snap(p);
  if (q !== p) return q;
  let best = radius(),
    result = p;
  for (const l of model.segments) {
    if (l.kind !== "wall") continue;
    const d = Trace.distance(p, l.a, l.b);
    if (d >= best) continue;
    const dx = l.b[0] - l.a[0],
      dy = l.b[1] - l.a[1];
    const t =
      ((p[0] - l.a[0]) * dx + (p[1] - l.a[1]) * dy) / (dx * dx + dy * dy);
    if (t > 0 && t < 1) {
      best = d;
      result = [Math.round(l.a[0] + t * dx), Math.round(l.a[1] + t * dy)];
    }
  }
  return result;
}
// Insert endpoints into existing walls. An opening on a wall replaces that interval.
function insert(kind, a, b) {
  const parts = [];
  for (const l of model.segments) {
    if (l.kind !== "wall") {
      parts.push(l);
      continue;
    }
    const points = [l.a, l.b];
    for (const p of [a, b])
      if (
        Trace.distance(p, l.a, l.b) <= 1 &&
        !points.some((q) => pointEqual(q, p))
      )
        points.push(p);
    points.sort((p, q) => Trace.dist(p, l.a) - Trace.dist(q, l.a));
    for (let i = 1; i < points.length; i++) {
      const u = points[i - 1],
        v = points[i];
      if (
        (pointEqual(u, a) && pointEqual(v, b)) ||
        (pointEqual(u, b) && pointEqual(v, a))
      )
        continue;
      parts.push({ kind: "wall", a: u, b: v });
    }
  }
  model.segments = [...parts, { kind, a, b }];
}
function snap(p, ignore) {
  const points = model.segments
    .flatMap((l) => [l.a, l.b])
    .filter((q) => !ignore || !pointEqual(q, ignore));
  const nearest = points.sort((a, b) => Trace.dist(a, p) - Trace.dist(b, p))[0];
  return nearest && Trace.dist(nearest, p) < radius() ? [...nearest] : p;
}
svg.addEventListener("pointerdown", (e) => {
  if (!model || !e.isPrimary) return;
  const p = position(e);
  if (tool === "label") {
    const text = $("name").value.trim();
    if (!text) return;
    remember();
    model.labels.push({ at: p, text });
    names++;
    $("name").value = "";
    mode("select");
    return;
  }
  if (tool !== "select") {
    const q = drawnPoint(p);
    if (!start) {
      start = q;
      refresh();
      return;
    }
    if (Trace.dist(q, start) < 2) return;
    remember();
    insert(tool, start, q);
    edits++;
    mode("select");
    return;
  }
  const selected =
    selection?.type === "segments" ? model.segments[selection.i] : null;
  const grip =
    selected &&
    [selected.a, selected.b].find((q) => Trace.dist(q, p) < radius() * 1.5);
  if (grip) {
    const ends = [];
    for (const s of model.segments)
      for (const k of ["a", "b"]) if (pointEqual(s[k], grip)) ends.push([s, k]);
    drag = { ends, old: grip };
  } else {
    selection = null;
    let best = radius();
    model.segments.forEach((l, i) => {
      const d = Trace.distance(p, l.a, l.b);
      if (d < best) {
        best = d;
        selection = { type: "segments", i };
      }
    });
    model.labels.forEach((l, i) => {
      if (Trace.dist(p, l.at) < radius() * 2) selection = { type: "labels", i };
    });
    if (selection?.type === "labels")
      drag = { label: model.labels[selection.i] };
  }
  if (drag) svg.setPointerCapture(e.pointerId);
  refresh();
});
svg.addEventListener("pointermove", (e) => {
  if (!drag || !e.isPrimary || !(e.buttons & 1)) return;
  if (!drag.changed) {
    remember();
    drag.changed = true;
    if (drag.label) names++;
    else edits++;
  }
  const p = position(e);
  if (drag.label) drag.label.at = p;
  else for (const [s, k] of drag.ends) s[k] = p;
  refresh();
});
function endDrag() {
  if (drag?.changed && drag.ends) {
    const [s, k] = drag.ends[0],
      p = snap(s[k], s[k]);
    for (const [line, end] of drag.ends) line[end] = p;
    if (model.segments.some((l) => pointEqual(l.a, l.b))) {
      drag = null;
      $("undo").click();
      return;
    }
  }
  drag = null;
  refresh();
}
svg.onpointerup = endDrag;
svg.onpointercancel = endDrag;
$("undo").onclick = () => {
  if (!undo.length) return;
  ({ model, edits, names } = undo.pop());
  $("reviewed").checked = false;
  mode("select");
};
$("remove").onclick = () => {
  if (!selection) return;
  remember();
  model[selection.type].splice(selection.i, 1);
  if (selection.type === "labels") names++;
  else edits++;
  mode("select");
};
$("tools").onclick = (e) => {
  if (e.target.dataset.tool) mode(e.target.dataset.tool);
};
$("label").onclick = () => {
  if (!$("name").value.trim()) {
    $("name").focus();
    $("hint").textContent =
      "Введите название комнаты, затем нажмите «Подписать».";
    return;
  }
  mode("label");
};
$("name").onkeydown = (e) => {
  if (e.key === "Enter") $("label").click();
};
$("reviewed").onchange = refresh;
function save(blob, filename) {
  const url = URL.createObjectURL(blob),
    a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}
$("json").onclick = () =>
  save(
    new Blob(
      [
        JSON.stringify(
          {
            version: 1,
            width: model.width,
            height: model.height,
            segments: model.segments,
            labels: model.labels,
            outline: model.outline,
            reviewed: $("reviewed").checked,
          },
          null,
          2,
        ),
      ],
      { type: "application/json" },
    ),
    "plan.json",
  );
$("png").onclick = async () => {
  if (!model || $("png").disabled) return;
  const ticket = generation,
    target = document.createElementNS(ns, "svg"),
    canvas = document.createElement("canvas");
  canvas.width = model.width * 2;
  canvas.height = model.height * 2;
  target.setAttribute("width", canvas.width);
  target.setAttribute("height", canvas.height);
  render(target, false);
  const image = new Image();
  image.src =
    "data:image/svg+xml;charset=utf-8," +
    encodeURIComponent(new XMLSerializer().serializeToString(target));
  try {
    await image.decode();
    canvas.getContext("2d").drawImage(image, 0, 0);
    canvas.toBlob((b) => {
      if (b && generation === ticket && !$("png").disabled) save(b, "plan.png");
    }, "image/png");
  } catch {
    $("hint").textContent =
      "Не удалось создать PNG. Сохраните JSON и повторите экспорт.";
  }
};
function dimensions(bytes) {
  const d = new DataView(bytes);
  if (d.getUint32(0) === 0x89504e47 && d.getUint32(4) === 0x0d0a1a0a)
    return [d.getUint32(16), d.getUint32(20)];
  if (d.getUint16(0) === 0xffd8) {
    let i = 2;
    while (i + 9 < d.byteLength && d.getUint8(i) === 255) {
      const code = d.getUint8(i + 1),
        len = d.getUint16(i + 2);
      if ([192, 193, 194].includes(code))
        return [d.getUint16(i + 7), d.getUint16(i + 5)];
      if (len < 2) break;
      i += 2 + len;
    }
  }
  throw Error("Выберите исправный PNG или JPEG.");
}
function reject(message) {
  $("state").textContent = "Повторите загрузку";
  $("state").classList.add("bad");
  $("retry").hidden = false;
  $("reason").textContent = message;
}
async function load(file, index) {
  const ticket = ++generation,
    t = performance.now();
  model = null;
  drag = null;
  undo = [];
  edits = names = 0;
  if (sourceURL) URL.revokeObjectURL(sourceURL);
  sourceURL = null;
  svg.replaceChildren();
  $("photo").hidden = true;
  $("photo").removeAttribute("src");
  $("name").value = "";
  $("stats").textContent = $("measure").textContent = "";
  $("source").textContent = file
    ? "Ваш файл"
    : index === 3
      ? "Тонкий контур"
      : "Пример S0" + (index + 1);
  $("controls").hidden = $("retry").hidden = true;
  $("png").disabled = true;
  $("reviewed").checked = false;
  $("state").classList.remove("bad");
  $("state").textContent = "Обработка…";
  document
    .querySelectorAll("[data-s]")
    .forEach((b) =>
      b.classList.toggle("active", Number(b.dataset.s) === index),
    );
  try {
    if (file) {
      if (
        !["image/png", "image/jpeg"].includes(file.type) ||
        file.size > 10000000
      )
        return reject(
          "Подходит PNG или JPEG до 10 МБ. Уменьшите файл и повторите загрузку.",
        );
      const [x, y] = dimensions(await file.arrayBuffer());
      if (ticket !== generation) return;
      if (!x || !y || x * y > 24000000 || Math.max(x, y) > 12000)
        return reject(
          "Уменьшите снимок до 24 Мп и 12 000 пикселей по стороне.",
        );
      sourceURL = URL.createObjectURL(file);
    }
    const img = new Image();
    img.src = file ? sourceURL : samples[index];
    await img.decode();
    if (ticket !== generation) return;
    $("photo").src = img.src;
    $("photo").hidden = false;
    const c = document.createElement("canvas"),
      s = Math.min(1, 960 / Math.max(img.width, img.height));
    const w = (c.width = Math.round(img.width * s)),
      h = (c.height = Math.round(img.height * s));
    const ctx = c.getContext("2d");
    ctx.fillStyle = "white";
    ctx.fillRect(0, 0, w, h);
    ctx.drawImage(img, 0, 0, w, h);
    const pixels = ctx.getImageData(0, 0, w, h).data;
    const gray = Uint8Array.from({ length: w * h }, (_, i) =>
      Math.round(
        0.299 * pixels[4 * i] +
          0.587 * pixels[4 * i + 1] +
          0.114 * pixels[4 * i + 2],
      ),
    );
    const out = Trace.extract(gray, w, h);
    if (out.status === "retry") {
      reject(out.message);
      return;
    }
    model = { ...out, ms: Math.round(performance.now() - t) };
    $("controls").hidden = false;
    mode("select");
  } catch {
    if (ticket === generation)
      reject(
        "Файл не удалось прочитать. Сохраните план как обычный PNG или JPEG и загрузите снова.",
      );
  }
}
$("open").onclick = $("again").onclick = () => $("file").click();
$("file").onchange = () => {
  const f = $("file").files[0];
  if (f) load(f, -1);
  $("file").value = "";
};
$("examples").onclick = (e) => {
  if (e.target.dataset.s !== undefined) load(null, Number(e.target.dataset.s));
};
load(null, 0);
