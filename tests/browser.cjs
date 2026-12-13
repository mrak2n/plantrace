// Exercise a local build exactly like a file opened after a clean clone.
const { chromium } = require("playwright");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { pathToFileURL } = require("node:url");
const input = "docs/quality/golden-dataset/";
const [simple, shared] = require("../" + input + "ui.json");
(async () => {
  fs.mkdirSync("evidence", { recursive: true });
  const browser = await chromium.launch({
    executablePath: process.env.CHROME_BIN || undefined,
  });
  const page = await browser.newPage({
    viewport: { width: 1270, height: 840 },
    locale: "ru-RU",
    acceptDownloads: true,
  });
  page.setDefaultTimeout(7000);
  const errors = [],
    requests = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  page.on("request", (r) => {
    if (/^https?:/.test(r.url())) requests.push(r.url());
  });
  const shot = (name) =>
    page.screenshot({ path: "evidence/" + name + ".png", fullPage: true });
  const goto = (file) =>
    page.goto(pathToFileURL(path.resolve("dist", file)).href);
  const click = (id) => page.locator(id).click();
  const pos = (p) =>
    page.locator("#drawing").evaluate((svg, [x, y]) => {
      const v = new DOMPoint(x, y).matrixTransform(svg.getScreenCTM());
      return [v.x, v.y];
    }, p);
  const tap = async (p) => page.mouse.click(...(await pos(p)));
  const download = async (id, name) => {
    const wait = page.waitForEvent("download");
    await click(id);
    const item = await wait;
    await item.saveAs("evidence/" + name);
  };
  const measure = () => page.locator("#measure").innerText();
  const read = (name) => JSON.parse(fs.readFileSync("evidence/" + name));
  const stats = { browser: browser.version() };
  try {
    await goto("hello.html");
    await shot("01-hello");
    await goto("index.html");
    await page.waitForSelector("#controls");
    await page.setInputFiles("#file", input + "S01-rectangle.png");
    await page.waitForSelector("#controls");
    await shot("02-auto");
    await download("#json", "auto.json");
    const before = read("auto.json");
    assert.equal(before.labels.length, 0);
    assert.equal(before.segments.length, 11);
    assert.ok(await page.isDisabled("#png"));
    await page.fill("#name", simple.label);
    await click("#label");
    await tap(simple.at);
    await click("#reviewed");
    await shot("03-reviewed");
    await download("#json", "reviewed.json");
    await download("#png", "export.png");
    const after = read("reviewed.json");
    assert.deepEqual(after.segments, before.segments);
    assert.equal(after.labels[0].text, simple.label);
    assert.ok(after.reviewed);
    stats.simple = await measure();
    await tap([90, 210]);
    await page.mouse.move(...(await pos([90, 70])));
    await page.mouse.down();
    await page.mouse.move(...(await pos([115, 95])), { steps: 6 });
    await page.mouse.up();
    assert.ok(await page.isDisabled("#png"));
    await download("#json", "moved.json");
    assert.notDeepEqual(read("moved.json").segments, before.segments);
    await click("#undo");
    await download("#json", "undo.json");
    assert.deepEqual(read("undo.json").segments, before.segments);
    await click("[data-tool=wall]");
    await tap([175, 250]);
    await tap([265, 295]);
    await download("#json", "added.json");
    assert.equal(read("added.json").segments.length, 12);
    await click('[data-s="1"]');
    await page.waitForSelector("#controls");
    await shot("04-shared");
    for (const p of shared.removeAt) {
      await tap(p);
      await click("#remove");
    }
    stats.shared = await measure();
    await click("#reviewed");
    await shot("05-corrected");
    await download("#json", "corrected.json");
    await download("#png", "corrected.png");
    const fixed = read("corrected.json");
    assert.ok(fixed.segments.every((l) => Math.max(l.a[0], l.b[0]) <= 525));
    assert.ok(
      fixed.segments.some(
        (l) => Math.abs(l.a[0] - l.b[0]) > 80 && Math.abs(l.a[1] - l.b[1]) > 80,
      ),
    );
    assert.ok(stats.shared.includes("геометрии 3"));
    await click('[data-s="2"]');
    await page.waitForSelector("#retry");
    await shot("06-retry");
    assert.ok(await page.isDisabled("#png"));
    assert.ok(await page.isHidden("#controls"));
    assert.match(await page.innerText("#reason"), /контраст/);
    await page.setInputFiles("#file", {
      name: "bad.png",
      mimeType: "image/png",
      buffer: Buffer.from("bad"),
    });
    await page.waitForSelector("#retry");
    assert.ok(await page.isDisabled("#png"));
    await page.setInputFiles("#file", input + "S31-jpeg.jpg");
    await page.waitForSelector("#controls");
    await page.fill("#name", "<script>alert(1)</script>");
    await click("#label");
    await tap(simple.at);
    assert.equal(await page.locator("#drawing script").count(), 0);
    await click('[data-s="3"]');
    await page.waitForSelector("#controls");
    await shot("08-outline");
    await download("#json", "outline.json");
    const outline = read("outline.json");
    assert.equal(outline.outline.length, 5);
    assert.equal(outline.segments.length, 5);
    for (const p of [
      [98, 72],
      [610, 72],
      [610, 305],
      [464, 428],
      [98, 428],
    ])
      assert.ok(
        outline.outline.some((q) => Math.hypot(p[0] - q[0], p[1] - q[1]) <= 10),
      );
    assert.ok(outline.segments.every((l) => l.kind === "wall"));
    assert.equal(outline.labels.length, 0);
    stats.outline = await measure();
    await click("#reviewed");
    await download("#png", "outline-export.png");
    await click("[data-tool=window]");
    await tap([250, 72]);
    await tap([360, 72]);
    await download("#json", "window.json");
    const changed = read("window.json");
    assert.equal(changed.segments.filter((l) => l.kind === "window").length, 1);
    assert.ok(changed.outline.length >= 5);
    assert.ok(await page.isDisabled("#png"));
    await click("#undo");
    await page.setInputFiles("#file", "docs/experiments/open.png");
    await page.waitForSelector("#retry");
    await page.setViewportSize({ width: 390, height: 844 });
    await click('[data-s="0"]');
    await page.waitForSelector("#controls");
    assert.ok(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
    await shot("07-mobile");
    assert.deepEqual(errors, []);
    assert.deepEqual(requests, []);
    stats.externalRequests = requests.length;
    fs.writeFileSync(
      "evidence/browser.json",
      JSON.stringify(stats, null, 2) + "\n",
    );
    console.log(stats);
  } catch (error) {
    await shot("failed");
    throw error;
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
