# Takes the README pictures from the built app: npm run build && python3 scripts/shots.py
# Needs playwright and Pillow.
import io, json, os, pathlib
from PIL import Image
from playwright.sync_api import sync_playwright

root = pathlib.Path(__file__).resolve().parent.parent
out = root / "docs" / "images"
app = (root / "dist" / "index.html").as_uri()


def image(pg):
    return Image.open(io.BytesIO(pg.screenshot())).convert("RGB")


def save(pg, name):
    im = image(pg)
    im.thumbnail((1440, 1440), Image.LANCZOS)
    im.quantize(256, method=Image.MEDIANCUT, dither=Image.NONE).save(out / f"{name}.png", optimize=True)


with sync_playwright() as p:
    b = p.chromium.launch(executable_path=os.environ.get("CHROME_PATH"), args=["--no-sandbox"])

    def fresh(scale=2):
        context = b.new_context(viewport={"width": 1440, "height": 880}, device_scale_factor=scale)
        pg = context.new_page()
        pg.goto(app)
        pg.wait_for_selector("#stage svg")
        return pg

    def tab(pg, name):
        pg.click(f'#tabs button[data-t="{name}"]')

    def demo(pg, name):
        pg.click("#demos") if pg.locator("#gallery").is_hidden() else None
        pg.click(f'#gallery [data-demo="{name}"]')
        pg.wait_for_timeout(300)

    def build(pg, what):
        pg.click("#demos") if pg.locator("#gallery").is_visible() else None
        pg.fill("#gen", what)
        pg.click("#genbtn")
        pg.wait_for_timeout(400)

    def run_sketch(pg, what):
        build(pg, what)
        tab(pg, "sim")
        if pg.locator('[data-code="edit"]').count():
            pg.click('[data-code="edit"]')
        pg.press("#csrc", "Control+Enter")

    # the animation: a sentence becomes a board, the board runs
    pg = fresh(1)
    frames, times = [], []

    def frame(ms):
        im = image(pg)
        im.thumbnail((960, 960), Image.LANCZOS)
        frames.append(im)
        times.append(ms)

    pg.click("#demos")
    frame(900)
    for part in ("traffic", "traffic light"):
        pg.fill("#gen", part)
        frame(350)
    pg.click("#genbtn")
    pg.wait_for_timeout(600)
    frame(1800)
    tab(pg, "sim")
    pg.wait_for_timeout(300)
    if pg.locator('[data-code="edit"]').count():
        pg.click('[data-code="edit"]')
    frame(900)
    pg.press("#csrc", "Control+Enter")
    pg.wait_for_timeout(500)
    for _ in range(14):
        frame(350)
        pg.wait_for_timeout(350)
    pal = frames[-1].quantize(255, method=Image.MEDIANCUT)
    gif = [f.quantize(palette=pal, dither=Image.NONE) for f in frames]
    gif[0].save(out / "demo.gif", save_all=True, append_images=gif[1:], duration=times, loop=0, optimize=True)

    pg = fresh()
    demo(pg, "555 blinker 2 Hz")
    tab(pg, "checks")
    save(pg, "screenshot")
    pg.click("#dimsbtn")
    save(pg, "board-settings")
    pg.keyboard.press("Escape")
    tab(pg, "checks")
    pg.click("#vsch")
    pg.wait_for_timeout(300)
    save(pg, "schematic")
    pg.click("#vtop")
    tab(pg, "guide")
    for _ in range(60):
        if "solder side" in pg.inner_text(".nowcard small"):
            break
        pg.keyboard.press("Enter")
    for _ in range(4):
        pg.keyboard.press("Enter")
    pg.wait_for_timeout(400)
    save(pg, "build-mode")
    tab(pg, "checks")
    tab(pg, "sim")
    pg.wait_for_selector("#simlive .pinrow")
    pg.wait_for_timeout(3000)
    save(pg, "simulate-mode")

    pg = fresh()
    demo(pg, "555 blinker 2 Hz")
    pg.select_option("#kind", "strip")
    pg.wait_for_timeout(900)
    save(pg, "stripboard")

    pg = fresh()
    run_sketch(pg, "traffic light")
    pg.wait_for_timeout(2500)
    save(pg, "arduino")

    pg = fresh()
    run_sketch(pg, "LCD 1602 with Arduino")
    pg.wait_for_selector("[data-pot]")
    pg.evaluate(
        "(() => { const s = document.querySelector('[data-pot]'); s.value = 0.95;"
        " s.dispatchEvent(new Event('input', { bubbles: true })); })()"
    )
    pg.wait_for_function("window.__pw.displays[0].device.lines()[0].startsWith('Hello')", timeout=30000)
    pg.wait_for_timeout(500)
    save(pg, "display")

    pg = fresh()
    run_sketch(pg, "BME280 with Arduino")
    pg.wait_for_function("document.querySelector('#cserial')?.textContent.includes('pressure') || "
                         "document.querySelector('#cserial')?.textContent.length > 60", timeout=30000)
    save(pg, "sensor")
    # MicroPython on a Pico: the wired pins offered while typing, then the pins over time
    pg = fresh()
    build(pg, "LED with Pico")
    tab(pg, "sim")
    pg.click('[data-code="edit"]')
    pg.wait_for_function("document.querySelector('#csrc').value.includes('from machine import')")
    pg.fill("#csrc", "from machine import Pin\n")
    pg.press("#csrc", "Control+End")
    pg.keyboard.type("led = Pin(")
    pg.wait_for_selector("#coffer:not([hidden])")
    save(pg, "python")

    pg = fresh()
    run_sketch(pg, "BME280 with Pico")
    pg.click('[data-signals="open"]')
    pg.wait_for_function(
        "document.querySelector('#talks')?.textContent.includes('I2C 0x76 (M2) writes')", timeout=30000
    )
    pg.locator("#talks button").last.dispatch_event("click")
    pg.wait_for_selector("#signalsfollow:visible")
    pg.locator("#signals").scroll_into_view_if_needed()
    save(pg, "signals")

    pg = fresh()
    demo(pg, "555 blinker 2 Hz")
    pg.click("#v3d")
    pg.wait_for_selector("#view3d[open]")
    pg.wait_for_timeout(1500)
    save(pg, "view3d")

    pg = fresh()
    demo(pg, "555 blinker 2 Hz")
    pg.select_option("#kind", "bread")
    pg.wait_for_timeout(900)
    save(pg, "breadboard")

    pg = fresh()
    demo(pg, "555 blinker 2 Hz")
    tab(pg, "checks")
    pg.click("#verbtn")
    for name in ("first try", "before stripboard"):
        pg.fill("#vername", name)
        pg.click("#verform button")
    save(pg, "versions")
    pg.keyboard.press("Escape")
    pg.click("#lookbtn")
    pg.select_option("#pref-theme", "light")
    pg.keyboard.press("Escape")
    box = pg.locator("#stage svg").bounding_box()
    for text, across, down in (("9 V in here", 0.45, 0.2), ("LED faces the front", 0.4, 0.55)):
        pg.keyboard.press("n")
        pg.mouse.click(box["x"] + box["width"] * across, box["y"] + box["height"] * down)
        pg.fill('#noteedit [name="text"]', text)
        pg.press('#noteedit [name="text"]', "Enter")
    pg.keyboard.press("Escape")
    pg.wait_for_timeout(4000)  # the last message fades first
    save(pg, "light-notes")

    # for the user guide: what Auto adds to a dropped LED, and a part that is kept where it is
    pg = fresh()
    pg.click("#demos") if pg.locator("#gallery").is_visible() else None
    pg.click("#auto")
    pg.fill("#q", "LED 5 mm")
    pg.click('#plist .part[data-id="led-5mm"]')
    box = pg.locator("#stage svg").bounding_box()
    pg.mouse.click(box["x"] + box["width"] * 0.5, box["y"] + box["height"] * 0.4)
    pg.wait_for_timeout(700)
    save(pg, "auto-drop")

    pg = fresh()
    demo(pg, "555 blinker 2 Hz")
    pg.click('#stage g[data-ref="U1"] .hit', button="right", force=True)
    pg.click('#ctx [data-act="l"]')
    pg.mouse.click(5, 300)
    pg.wait_for_timeout(300)
    area = pg.locator('#stage g[data-ref="U1"]').bounding_box()
    clip = {"x": area["x"] - 130, "y": area["y"] - 110, "width": area["width"] + 260, "height": area["height"] + 220}
    Image.open(io.BytesIO(pg.screenshot(clip=clip))).convert("RGB").save(out / "keep-in-place.png", optimize=True)

    pg = fresh()
    demo(pg, "555 blinker 2 Hz")
    tab(pg, "checks")
    pg.click('#stage g[data-ref="R1"] .hit', button="right", force=True)
    save(pg, "part-menu")
    pg.keyboard.press("Escape")
    pg.click("#foot", button="right")
    save(pg, "layout-menu")

    # a volume pot and two jacks on wires off the board
    pg = fresh()
    board = {"cols": 24, "rows": 14, "maxH": 0}
    ids = [("R1", "pot-panel"), ("J1", "dc-jack-panel"), ("SW1", "toggle-spdt"), ("R2", "res-quarter"), ("R3", "res-quarter")]
    parts = [{"ref": r, "id": i, "x": 4 + 6 * (n % 3), "y": 3 + 5 * (n // 3), "rot": 0} for n, (r, i) in enumerate(ids)]
    nets = [("VCC", "J1.1 SW1.2"), ("IN", "SW1.1 R2.1"), ("A", "R2.2 R1.3"), ("B", "R1.2 R3.1"), ("GND", "J1.2 R1.1 R3.2")]
    project = {"board": board, "parts": parts, "nets": [{"name": n, "pins": q.split()} for n, q in nets]}
    pg.set_input_files("#file", files=[{"name": "pedal.json", "mimeType": "application/json", "buffer": json.dumps(project).encode()}])
    pg.wait_for_function("window.__pw.doc.parts.length === 5")
    for ref in ("R1", "J1", "SW1"):
        pg.click(f'#stage g[data-ref="{ref}"] .hit', button="right", force=True)
        pg.click('#ctx [data-act="case"]')
    pg.click("#route")
    pg.wait_for_timeout(2500)
    save(pg, "off-board")
    b.close()
