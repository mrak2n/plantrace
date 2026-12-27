"""Local editor roundtrip on dev. No training or changes to the golden set."""
import json
import os
import tempfile
from pathlib import Path
from xml.etree import ElementTree

from playwright.sync_api import expect, sync_playwright

BASE = "http://127.0.0.1:" + str(int(os.getenv("PLANTRACE_PORT", "8877")))
GOLDEN = Path(os.getenv("PT_IMAGES", "docs/quality/golden-dataset/images"))


def check_dock(page, board, dock):
    size = page.viewport_size
    for width in (735, 1350):
        page.set_viewport_size({"width": width, "height": 780})
        work = page.locator(board).bounding_box()
        layers = page.locator(dock).bounding_box()
        assert work["x"] + work["width"] <= layers["x"] + 1
        assert layers["x"] + layers["width"] <= width + 1
    page.set_viewport_size(size)


def check_review_theme(page, port):
    """Use one dev plan and block writes in this test context."""
    url = f"http://127.0.0.1:{port}"
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))

    def only_dev(route):
        response = route.fetch()
        data = response.json()
        rows = [r for r in data["rows"] if r["id"] == "PT-015" and r["split"] == "dev"]
        assert len(rows) == 1
        data.update(rows=rows, queue=["PT-015"])
        route.fulfill(response=response, json=data)

    page.route(url + "/rows", only_dev)
    page.route(url + "/save", lambda route: route.abort())
    page.route(url + "/photo/*", lambda route: route.continue_()
               if route.request.url == url + "/photo/PT-015" else route.abort())
    page.goto(url)
    expect(page.locator("#eye")).to_be_enabled()
    expect(page.locator("#title")).to_have_text("PT-015")
    expect(page.locator("#canvas")).to_have_css("background-color", "rgb(255, 255, 255)")
    canvas = page.locator("#canvas")
    before = canvas.screenshot()
    for mode in ("light", "dark"):
        page.emulate_media(color_scheme=mode)
        expect(page.locator("header")).to_have_css("background-color", "rgb(29, 29, 30)")
        assert canvas.screenshot() == before
    check_dock(page, "#viewport", "aside")
    expect(page.locator("#expected")).to_be_hidden()
    page.locator("#manual summary").first.click()
    expect(page.locator("#expected")).to_be_visible()
    page.locator("#manual summary").first.click()
    for layer in ("photo", "boundary"):
        eye = page.locator(f'[data-eye="{layer}"]')
        eye.click()
        assert canvas.screenshot() != before
        eye.click()
        assert canvas.screenshot() == before
    if os.getenv("PT_REVIEW_PREVIEW"):
        page.screenshot(path=os.getenv("PT_REVIEW_PREVIEW"))
    page.goto(url + "/dashboard")
    expect(page.locator("header")).to_have_css("background-color", "rgb(29, 29, 30)")
    assert not errors, errors
    print("PT-015: dark review and dashboard, identical canvas under both system themes.")


def check(page, folder):
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.set_default_timeout(4500)
    page.goto(BASE)
    if page.locator("#start").is_visible():
        page.locator("#tryExample").click()
    expect(page.locator("header")).to_have_css("background-color", "rgb(29, 29, 30)")
    expect(page.locator("#scene > rect")).to_have_attribute("fill", "#fcfbf7")
    expect(page.locator("#scene polygon")).to_have_attribute("stroke", "#515153")
    expect(page.locator("#scene image")).to_have_count(0)
    check_dock(page, ".board", "#layerPanel")
    size = page.viewport_size
    page.set_viewport_size({"width": 390, "height": 844})
    expect(page.locator("#layerPanel")).to_be_hidden()
    page.locator("#layerButton").click()
    expect(page.locator("#layerPanel")).to_be_visible()
    page.locator("#layerButton").click()
    page.set_viewport_size(size)
    expect(page.locator("#layerPanel")).to_be_visible()
    if os.getenv("PT_EXAMPLE"):
        page.screenshot(path=os.getenv("PT_EXAMPLE"))
    page.locator("#file").set_input_files(GOLDEN / "PT-035.png")
    page.locator("#openEditor").click(timeout=15000)
    stage = page.locator("#scene")

    def click(x, y):
        box = stage.bounding_box()
        page.mouse.click(box["x"]+box["width"]*x, box["y"]+box["height"]*y)

    def download(button, name):
        if button in {"#save", "#project"}:
            page.locator("#export").click()
        with page.expect_download() as result:
            page.locator(button).click()
        path = folder / name
        result.value.save_as(path)
        return path

    def move(selector):
        box = stage.locator(selector).first.bounding_box()
        x, y = box["x"] + box["width"]/2, box["y"] + box["height"]/2
        page.mouse.move(x, y)
        page.mouse.down()
        page.mouse.move(x+18, y+9, steps=4)
        page.mouse.up()

    page.locator('[data-tool="outline"]').click()
    start = stage.locator("circle").first.get_attribute("cx")
    move("circle")
    assert start != stage.locator("circle").first.get_attribute("cx")
    page.locator("#undo").click()
    page.locator("#redo").click()
    page.locator('[data-tool="measure"]').click()
    click(.2,.3)
    click(.5,.3)
    page.locator("#centimeters").fill("450")
    page.locator("#rulerForm button.primary").click()
    page.locator("#properties summary").click()
    expect(page.locator("#scaleLabel")).to_contain_text("px/м")
    page.locator("#properties summary").click()
    page.locator('[data-tool="wall"]').click()
    for x, y in [(.2,.3),(.45,.3),(.45,.3),(.45,.55)]:
        click(x,y)
    expect(stage.locator("line")).to_have_count(2)
    page.locator('[data-tool="move"]').click()
    click(.32,.3)
    move("circle:last-child")
    wall = stage.locator("line")
    assert wall.first.get_attribute("x2") == wall.last.get_attribute("x1")
    for kind,x,y in [("bed",.32,.56),("chair",.6,.55),("wc",.78,.41)]:
        page.locator("#items").click()
        page.locator(f'[data-tool="{kind}"]').click()
        click(x,y)
    move('[data-kind="item"]')
    page.locator("#width").fill("155")
    page.locator("#width").press("Tab")
    page.locator("#rotate").click()
    saved = download("#project","draft.json")
    data = json.loads(saved.read_text())["plan"]
    assert data["items"][0]["width"] == 155 and data["items"][0]["angle"] == 90
    page.locator("#remove").click()
    expect(stage.locator('[data-kind="item"]')).to_have_count(2)
    page.locator("#import").set_input_files(saved)
    expect(stage.locator('[data-kind="item"]')).to_have_count(3)
    expect(page.locator("#layerPanel")).to_be_visible()
    page.locator("#layerButton").click()
    expect(page.locator("#layerPanel")).to_be_hidden()
    page.locator("#layerButton").click()
    page.locator("#lockWalls").click()
    expect(page.locator('[data-tool="wall"]')).to_be_disabled()
    page.locator("#showItems").click()
    expect(stage.locator('[data-kind="item"]')).to_have_count(0)
    page.locator("#showItems").click()
    page.locator("#opacity").press("ArrowLeft")
    expect(stage.locator("image")).to_have_attribute("opacity","0.67")
    page.keyboard.press("Escape")
    svg = ElementTree.parse(download("#save","drawing.svg")).getroot()
    assert len(svg.findall(".//{*}g[@id='furniture']/{*}g")) == 3 and not svg.findall(".//{*}image")
    assert len(svg.findall(".//{*}line")) == 2
    if os.getenv("PT_PREVIEW"):
        page.screenshot(path=os.getenv("PT_PREVIEW"))
    download("#project", "final.json")
    page.locator("#review").click()
    page.locator("#openEditor").click()
    expect(stage.locator("line")).to_have_count(2)
    page.locator("#review").click()
    page.locator("#reportButton").click()
    raw = json.loads(download('a[download="plan.json"]', "raw.json").read_text())
    assert data["outline"] != raw["contour"]
    page.locator("#file").set_input_files(GOLDEN / "PT-014.png")
    expect(page.locator("#status")).to_contain_text("Переснимите")
    expect(page.locator("#openEditor")).to_be_hidden()
    assert not errors, errors
    print("PT-035: outline, undo/redo, scale, joined walls, resize, rotate, JSON, SVG, original preserved. PT-014: retake OK.")


if __name__ == "__main__":
    with sync_playwright() as pw, tempfile.TemporaryDirectory() as tmp:
        with pw.chromium.launch(channel=os.getenv("PT_BROWSER_CHANNEL")) as browser:
            viewport = {"width": 1350, "height": 850}
            if os.getenv("PT_REVIEW_PORT"):
                check_review_theme(browser.new_page(viewport=viewport), int(os.environ["PT_REVIEW_PORT"]))
            check(browser.new_page(viewport=viewport), Path(tmp))
