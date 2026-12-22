# Takes the README pictures from the built app: npm run build && python3 scripts/shots.py
# Needs playwright and Pillow.
import io, os, pathlib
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
    b.close()
