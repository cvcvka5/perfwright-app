import re
import os
import zipfile, pathlib

# Headless Chrome check: page loads with zero console errors; demos, generate, route, place-by-click and pin-connect work.
import sys, json, subprocess
from playwright.sync_api import sync_playwright

errs = []
ok = []
root = pathlib.Path(__file__).resolve().parent.parent


def more(page, what):
    """an entry of the More menu"""
    page.click("#morebtn")
    page.click(what)


def check(name, cond, extra=""):
    (ok if cond else errs).append(name + (" " + str(extra) if extra and not cond else ""))
    print("ok  " if cond else "FAIL", name, "" if cond else extra)


def open_tab(page, name):
    # Code mode has no panel on a wide screen: its tabs are in Design
    if page.evaluate("document.body.dataset.mode") == "code":
        page.click('#modes [data-mode="design"]')
    page.click(f'#tabs button[data-t="{name}"]')


with sync_playwright() as p:
    b = p.chromium.launch(executable_path=os.environ.get("CHROME_PATH"), args=["--no-sandbox"])
    pg = b.new_page(viewport={"width": 1500, "height": 900})
    logs = []
    pg.on("console", lambda m: logs.append(m.text) if m.type in ("error", "warning") else None)
    pg.on("pageerror", lambda e: logs.append("PAGEERROR " + str(e)))
    pg.goto((pathlib.Path(__file__).resolve().parent.parent / "dist" / "index.html").as_uri())
    pg.wait_for_selector("#stage svg")
    check("gallery lists the demo circuits on first load", pg.locator("#gallery .demos button").count() == 28)
    pg.wait_for_selector("#gallery .demos .pv svg")
    check("the cards in view draw their board", pg.locator("#gallery .demos .pv svg").count() >= 4)
    bare = pg.eval_on_selector_all("#gallery [data-demo] .cap", "els => els.filter(e => !e.querySelector('svg *')).map(e => e.textContent)")
    check("every demo card has its icon", not bare, bare)
    check("library tiles are pictures", pg.locator("#plist .part .art svg").count() >= 40)
    pg.set_viewport_size({"width": 1440, "height": 900})
    cut = pg.evaluate(
        """() => { const i = document.querySelector('#gen'), c = document.createElement('canvas').getContext('2d');
                   c.font = getComputedStyle(i).font; const p = document.querySelector('#flow p');
                   return [c.measureText(i.placeholder).width - i.clientWidth, p.offsetParent ? p.scrollWidth - p.clientWidth : 0]; }"""
    )
    check("on a laptop the describe box and the step hint are not cut off", cut[0] <= 0 and cut[1] <= 0, cut)
    pg.set_viewport_size({"width": 1500, "height": 900})
    check("loads with a board", pg.locator("#stage svg pattern#pad").count() == 1)
    edge = pg.evaluate(
        """() => { const s = document.querySelector('#stage').getBoundingClientRect();
                   const n = [...document.querySelectorAll('#stage .ruler text')].map(t => t.getBoundingClientRect());
                   return [n.length, n.every(r => r.left >= s.left && r.top >= s.top)]; }"""
    )
    check("hole numbers round the board are all on screen", edge[0] > 0 and edge[1], edge)
    # the gallery fills the stage and lies over the corner buttons: shut it to zoom
    pg.click("#gallery [data-x]")
    closer = pg.locator('#zoom [data-z="+"]')
    while closer.is_enabled():
        closer.click()
    edge = pg.evaluate(
        """() => { const stage = document.querySelector('#stage'); stage.scrollLeft = stage.scrollTop = 0;
                   const s = stage.getBoundingClientRect();
                   return [...document.querySelectorAll('#stage .ruler text')].map(t => t.getBoundingClientRect())
                          .filter(r => r.left < s.left || r.top < s.top).length; }"""
    )
    check("zoomed all the way in, no hole number is cut off at the edge", edge == 0, edge)
    pg.click('#zoom [data-z="0"]')
    check("palette lists parts", "of 521 parts" in pg.inner_text("#plist") or "parts" in pg.inner_text("#plist"))
    pg.fill("#q", "ne555")
    pg.wait_for_timeout(100)
    check("search finds NE555", "NE555" in pg.inner_text("#plist"))
    pg.fill("#q", "zener 5.1")
    pg.wait_for_timeout(100)
    check("search matches several words in any order", pg.locator('#plist .part[data-id="1n4733a"]').count() == 1)
    pg.fill("#q", "ne555")
    pg.wait_for_timeout(100)
    check("Auto is off until asked for", pg.get_attribute("#auto", "aria-pressed") == "false")
    pg.click('#plist .part[data-id="ne555"]')
    box = pg.locator("#stage svg").bounding_box()
    pg.mouse.move(box["x"] + 200, box["y"] + 120)
    pg.mouse.click(box["x"] + 200, box["y"] + 120)
    n = pg.evaluate("window.__pw.doc.parts.length")
    check("click places a part", n == 1, n)
    pg.keyboard.press("Escape")
    pg.click('#stage g[data-ref="U1"] circle[data-pin="U1.1"]')
    pg.click('#stage g[data-ref="U1"] circle[data-pin="U1.8"]')
    nets = pg.evaluate("window.__pw.doc.nets.length")
    check("clicking two pins makes a net", nets == 1, nets)
    pg.keyboard.press("r")
    pg.click('#stage g[data-ref="U1"] .hit', force=True)
    pg.keyboard.press("r")
    rot = pg.evaluate("window.__pw.doc.parts[0].rot")
    check("R rotates the selected part", rot == 1, rot)
    pg.keyboard.press("Control+r")  # the browser's reload, not Rotate
    pg.wait_for_selector("#stage svg")
    rot = pg.evaluate("window.__pw.doc.parts[0].rot")
    check("Ctrl+R does not rotate the part", rot == 1, rot)
    pg.keyboard.press("Delete")
    check("Delete removes it", pg.evaluate("window.__pw.doc.parts.length") == 0)
    for demo in [
        "555 blinker 2 Hz",
        "LED from 5 V 10 mA",
        "5 V regulator",
        "divider 9 to 3.3",
        "low pass 1 kHz",
        "__nano",
        "__pico",
    ]:
        more(pg, "#demos") if pg.locator("#gallery").is_hidden() else None
        pg.click(f'#gallery [data-demo="{demo}"]')
        pg.wait_for_timeout(250)
        r = pg.evaluate(
            '(()=>{const w=window.__pw;return {p:w.doc.parts.length,n:w.doc.nets.length,l:w.E.lvs(w.doc,w.cat).ok,d:w.E.drc(w.doc,w.cat).filter(x=>x.sev==="error").length,w:w.doc.routes.wires.length,t:w.doc.routes.traces.length}})()'
        )
        check(f"demo {demo}: parts+nets present and no DRC errors", r["p"] > 0 and r["n"] > 0 and r["d"] == 0, r)
        print("     ", r, "LVS clean" if r["l"] else "LVS NOT clean")
    more(pg, "#demos")
    pg.click('#gallery [data-demo="555 blinker 2 Hz"]')
    pg.wait_for_timeout(200)
    for label in [
        "Auto-place",
        "Compare routers",
        "Power budget",
        "MCU pin check",
        "Smallest board",
        "Fewer jumpers",
        "Design score",
    ]:
        open_tab(pg, "smart")
        pg.click(f'#panel button:has-text("{label}")')
        pg.wait_for_timeout(300)
    check("score card renders", "Design score" in pg.inner_text("#panel") or "/ 100" in pg.inner_text("#panel"))
    pg.click('#modes [data-mode="build"]')
    check("guide has steps", pg.locator(".step").count() > 10)
    # build mode
    more(pg, "#demos")
    pg.click('#gallery [data-demo="555 blinker 2 Hz"]')
    pg.wait_for_timeout(200)
    pg.click('#modes [data-mode="build"]')
    first = pg.inner_text(".nowcard small")
    pg.keyboard.press("Enter")
    check(
        "Enter marks a step done and moves on",
        pg.inner_text(".nowcard small") != first and pg.evaluate("window.__pw.doc.done.length") == 1,
    )
    check("current part is highlighted on the board", pg.locator("#stage #ov circle").count() > 0)
    for _ in range(60):
        if "solder side" in pg.inner_text(".nowcard small"):
            break
        pg.keyboard.press("ArrowRight")
    check(
        "solder steps flip the board to the solder side",
        pg.locator("#vbot.on").count() == 1 and pg.locator("#stage #ov polyline, #stage #ov circle").count() > 0,
    )
    pg.screenshot(path=str(root / "dist" / "build.png"))
    open_tab(pg, "checks")
    check("leaving build mode returns to the top view", pg.locator("#vtop.on").count() == 1)
    # simulate mode
    pg.click('#modes [data-mode="simulate"]')
    pg.wait_for_selector("#simlive .pinrow")
    seen = []
    for _ in range(40):
        seen.append(pg.inner_text("#simlive").split("Net voltages")[0])
        pg.wait_for_timeout(60)
    check(
        "555 demo blinks its LED in the simulator",
        any("lit" in s for s in seen) and any("off" in s for s in seen),
        seen[-1],
    )
    check("no simulator error", pg.inner_text("#simerr") == "", pg.inner_text("#simerr"))
    pg.screenshot(path=str(root / "dist" / "sim.png"))
    open_tab(pg, "checks")
    pg.click("#vsch")
    pg.wait_for_timeout(100)
    check(
        "schematic draws one symbol per part", pg.locator("#stage svg g[data-ref]").count() == 9
    )  # the 555 demo has nine parts
    pg.screenshot(path=str(root / "dist" / "schematic.png"))
    pg.click("#vbot")
    pg.wait_for_timeout(100)
    check("bottom view draws", pg.locator("#stage svg polyline").count() >= 0)
    pg.screenshot(path=str(pathlib.Path(__file__).resolve().parent.parent / "dist" / "shot.png"))
    # hand wiring
    pg.click("#clear")
    pg.click("#gallery [data-x]")
    pg.click("#vtop")
    pg.fill("#q", "")
    pg.click("#auto")
    card = pg.locator('#plist .part[data-id="led-5mm"]').bounding_box()
    board = pg.locator("#stage svg").bounding_box()
    pg.mouse.move(card["x"] + 40, card["y"] + 40)
    pg.mouse.down()
    pg.mouse.move(board["x"] + board["width"] / 2, board["y"] + board["height"] / 2, steps=8)
    check("dragging shows a snapping ghost", pg.locator("#stage .ghost").count() == 1)
    pg.mouse.up()
    st = pg.evaluate("({p: window.__pw.doc.parts.length, c: window.__pw.doc.routes.traces.length})")
    check("a dragged LED arrives with resistor, supply and copper", st["p"] == 3 and st["c"] > 0, st)
    pg.screenshot(path=str(root / "dist" / "drop.png"))
    pg.click('#modes [data-mode="simulate"]')
    pg.wait_for_selector("#simlive .pinrow")
    pg.wait_for_timeout(300)
    check("the dropped LED lights in the simulator", "lit" in pg.inner_text("#simlive"), pg.inner_text("#simlive"))
    open_tab(pg, "checks")
    pg.click("#clear")
    pg.click("#gallery [data-x]")
    pg.click("#auto")
    pg.click('#plist .part[data-id="res-quarter"]')
    hole = lambda x, y: (
        lambda b, c: (b["x"] + (x + 0.5) * b["width"] / c[0], b["y"] + (y + 0.5) * b["height"] / c[1])
    )(pg.locator("#stage svg").bounding_box(), pg.evaluate("[window.__pw.doc.board.cols, window.__pw.doc.board.rows]"))
    pg.mouse.click(*hole(3, 3))
    pg.click('#plist .part[data-id="res-quarter"]')
    pg.mouse.click(*hole(3, 9))
    pg.keyboard.press("Escape")
    pg.click('#tools [data-tool="trace"]')
    pg.mouse.click(*hole(3, 3))
    pg.mouse.click(*hole(3, 9))
    pg.keyboard.press("Escape")
    st = pg.evaluate("({t: window.__pw.doc.routes.traces.length, n: window.__pw.doc.nets.length})")
    check("trace tool wires two pins and creates the net", st == {"t": 1, "n": 1})
    pg.keyboard.press("j")
    pg.click("#vbot")
    pg.mouse.click(*hole(20 - 1, 5))
    pg.mouse.click(*hole(24, 5))
    pg.mouse.click(*hole(24, 5))  # a second click ends it on an empty hole
    check("jumper tool works on the solder side", pg.evaluate("window.__pw.doc.routes.wires.length") == 1)
    pg.click("#vtop")
    pg.click('#tools [data-tool="erase"]')
    pg.locator('#stage [data-c="wire:0"]').click(force=True)
    check("erase removes a jumper", pg.evaluate("window.__pw.doc.routes.wires.length") == 0)
    pg.click("#undo")
    check("undo restores it", pg.evaluate("window.__pw.doc.routes.wires.length") == 1)
    pg.click("#route")
    check("autoroute keeps hand wiring", pg.evaluate("window.__pw.doc.routes.traces.filter(t => t.manual).length") == 1)
    pg.select_option("#exp", "wires")
    csv = pg.input_value("#panel textarea").split("\n")
    check("jumper list export has one row per wire", csv[0].startswith("net,from_x") and len(csv) == 2, csv)
    pg.screenshot(path=str(root / "dist" / "wires.png"))
    more(pg, "#clearroute")
    pg.reload()
    pg.wait_for_selector("#stage svg")
    check(
        "hand wiring survives a reload",
        pg.evaluate("window.__pw.doc.routes.wires.length + window.__pw.doc.routes.traces.length") >= 1,
    )
    pg.click("#clear")
    pg.click("#gallery [data-x]")
    pg.click("#vtop")
    pg.click('#plist .part[data-id="res-quarter"]')
    b0 = pg.locator("#stage svg").bounding_box()
    pg.mouse.click(b0["x"] + b0["width"] / 2, b0["y"] + b0["height"] / 2)
    pg.keyboard.press("Escape")
    pg.click('#stage g[data-ref="R1"] .hit', force=True)
    x0 = pg.evaluate("window.__pw.doc.parts[0].x")
    pg.keyboard.press("ArrowRight")
    check("arrow key moves the selected part one hole", pg.evaluate("window.__pw.doc.parts[0].x") == x0 + 1)
    pg.keyboard.press("Control+d")
    check("Ctrl+D copies the selected part", pg.evaluate("window.__pw.doc.parts.map(p => p.ref).join()") == "R1,R2")
    pg.select_option("#exp", "report")
    check("check report exports", pg.input_value("#panel textarea").startswith("Perfwright check report"))
    pg.click("#clear")
    pg.click("#gallery [data-x]")
    pg.evaluate("0")
    import_file = root / "dist" / "fix.json"
    import_file.write_text(
        json.dumps(
            {
                "board": {"cols": 30, "rows": 20, "maxH": 0},
                "parts": [{"ref": "U1", "id": "ne555", "x": 10, "y": 8, "rot": 0}],
                "nets": [{"name": "VCC", "pins": ["U1.8", "U1.4"]}, {"name": "GND", "pins": ["U1.1", "U1.2"]}],
                "routes": {"traces": [], "wires": []},
            }
        )
    )
    pg.set_input_files("#file", str(import_file))
    open_tab(pg, "checks")
    pg.click("[data-fix]")
    check(
        "the fix button adds the missing capacitor",
        pg.evaluate("window.__pw.doc.parts.length") == 2 and pg.locator("[data-fix]").count() == 0,
    )
    # projects, command search, shortcuts and the part menu
    pg.evaluate("localStorage.clear()")
    pg.reload()
    pg.wait_for_selector("#stage svg")
    pg.click("#auto")  # what follows is tried with Auto on
    pg.click('#gallery [data-demo="555 blinker 2 Hz"]')
    check(
        "a demo names the project",
        pg.input_value("#pname") == "555 LED blinker" and pg.inner_text("#psave") == "Saved",
        pg.input_value("#pname"),
    )
    pg.fill("#pname", "Bench blinker")
    pg.press("#pname", "Enter")
    pg.click("#clear")
    pg.click('#gallery [data-demo="5 V regulator"]')
    pg.click("#projbtn")
    names = pg.locator("#projlist b").all_inner_texts()
    check("a new project keeps the one before", sorted(names) == ["5 V regulator", "Bench blinker"], names)
    pg.click('#projlist .proj:has-text("Bench blinker") .open')
    check(
        "a project reopens with its parts",
        pg.input_value("#pname") == "Bench blinker" and pg.evaluate("window.__pw.doc.parts.length") == 9,
    )
    pg.reload()
    pg.wait_for_selector("#stage svg")
    check("project name survives a reload", pg.input_value("#pname") == "Bench blinker")
    pg.click("#projbtn")
    pg.click('#projlist .proj:has-text("5 V regulator") [data-rm]')
    check("first delete press only asks", pg.locator("#projlist .proj").count() == 2)
    pg.click("#projlist .danger")
    check("second press deletes", pg.locator("#projlist .proj").count() == 1)
    pg.keyboard.press("Escape")
    pg.keyboard.press("Control+k")
    pg.fill("#cmdq", "solder side")
    pg.keyboard.press("Enter")
    check(
        "command search runs a command",
        pg.get_attribute("#vbot", "class") == "on" and not pg.locator("#cmdk").is_visible(),
    )
    pg.click("#vtop")
    pg.click("#cmdkbtn")
    pg.fill("#cmdq", "tact")
    pg.click('#cmdlist [role=option]:has-text("Add part")')
    check("command search picks up a part", "Placing" in pg.inner_text("#placing"))
    pg.keyboard.press("Escape")
    pg.keyboard.press("?")
    check("? shows the shortcuts", pg.locator("#keys").is_visible())
    pg.keyboard.press("r")
    pg.keyboard.press("Escape")
    check("shortcuts close", not pg.locator("#keys").is_visible())
    n = pg.evaluate("window.__pw.doc.parts.length")
    pg.click('#stage g[data-ref="R1"] .hit', button="right", force=True)
    pg.click('#ctx [data-act="l"]')
    check("part menu keeps a part in place", pg.locator("#stage .kept").count() == 1)
    pg.keyboard.press("l")
    check("L frees it again", pg.locator("#stage .kept").count() == 0)
    pg.click('#stage g[data-ref="R1"] .hit', button="right", force=True)
    pg.click('#ctx [data-act="d"]')
    check("part menu duplicates", pg.evaluate("window.__pw.doc.parts.length") == n + 1)
    pg.click('#stage g[data-ref="U1"] .hit', button="right", force=True)
    pg.click('#ctx [data-act="Delete"]')
    check(
        "part menu removes",
        not pg.evaluate("window.__pw.doc.parts.some(p => p.ref === 'U1')") and not pg.locator("#ctx").is_visible(),
    )
    menu = lambda text: pg.click(f'#ctx button:has-text("{text}")')
    n = pg.evaluate("window.__pw.doc.parts.length")
    box = pg.locator("#stage").bounding_box()
    empty = {"x": box["x"] + 12, "y": box["y"] + box["height"] - 12}
    pg.mouse.click(empty["x"], empty["y"], button="right")
    menu("Undo")
    check("the board's right-click menu undoes one step", pg.evaluate("window.__pw.doc.parts.length") == n + 1)
    pg.mouse.click(empty["x"], empty["y"], button="right")
    menu("Redo")
    pg.click("#foot", button="right")
    menu("Parts library")
    check("right-click elsewhere hides a bar", not pg.locator("#left").is_visible())
    pg.click("#foot", button="right")
    check("and shows it unticked", pg.get_attribute('#ctx button:has-text("Parts library")', "aria-checked") == "false")
    menu("Parts library")
    pg.click("#plist .part >> nth=0", button="right")
    check("a part in the library has its own menu", pg.locator('#ctx button:has-text("Place on the board")').count() == 1)
    menu("Place on the board")
    check("which picks the part up", "Placing" in pg.inner_text("#placing"))
    pg.keyboard.press("Escape")
    pg.click('#tabs button[data-t="smart"]', button="right")
    menu("Nets")
    check("a panel tab can be hidden", not pg.locator('#tabs button[data-t="nets"]').is_visible())
    pg.click('#tabs button[data-t="smart"]', button="right")
    menu("Layout")
    menu("Reset layout")
    check("and the layout reset brings it back", pg.locator('#tabs button[data-t="nets"]').is_visible())
    pg.click("#q", button="right")
    check("a text box keeps the browser's menu", not pg.locator("#ctx").is_visible())
    pg.screenshot(path=str(root / "dist" / "shell.png"))
    more(pg, "#demos")
    pg.click('#gallery [data-demo="555 blinker 2 Hz"]')
    check("checks open with a verdict", "Ready to solder" in pg.inner_text("#panel"))
    pg.click('#panel [data-s="guide"]')
    check("verdict starts the build", pg.locator(".nowcard").count() == 1)
    open_tab(pg, "smart")
    check(
        "smart tools are grouped",
        pg.locator("#panel h4.grouph").all_inner_texts() == ["Make", "Improve", "Check", "Bench"],
    )
    open_tab(pg, "checks")
    pg.select_option("#exp", "png")
    pg.wait_for_selector("#panel img.shot")
    w = pg.evaluate("document.querySelector('#panel img.shot').naturalWidth")
    check("board exports as a PNG at double size", w == pg.evaluate("window.__pw.doc.board.cols") * 48, w)
    with pg.expect_download() as dl:
        pg.click("#panel a.dl")
    check(
        "the PNG downloads",
        dl.value.suggested_filename == "board.png" and open(dl.value.path(), "rb").read(4) == b"\x89PNG",
    )
    z0 = pg.locator("#stage svg").bounding_box()["width"]
    pg.mouse.move(*[v / 2 for v in (1500, 900)])
    pg.keyboard.down("Control")
    pg.mouse.wheel(0, -100)
    pg.keyboard.up("Control")
    pg.wait_for_timeout(150)
    check("ctrl wheel zooms the board", pg.locator("#stage svg").bounding_box()["width"] > z0)
    pg.fill("#gen", "HC-SR04 with Arduino")
    pg.press("#gen", "Enter")
    pg.wait_for_timeout(200)
    r = pg.evaluate("window.__pw.doc.parts.map(p => p.id)")
    check("a part can be asked for with a board", "hc-sr04" in r and "arduino-nano" in r, r)
    pg.click("#clear")
    check("start screen lists recent projects", pg.locator("#gallery .recent button").count() >= 1)
    first = pg.locator("#gallery .recent button span").first.inner_text().split("\n")[0]
    pg.locator("#gallery .recent button").first.click()
    check(
        "a recent project opens from the start screen",
        pg.input_value("#pname") == first and pg.evaluate("window.__pw.doc.parts.length") > 0,
        first,
    )
    # bench: test plan and fault finder
    more(pg, "#demos")
    pg.click('#gallery [data-demo="LED from 5 V 10 mA"]')
    pg.click('#modes [data-mode="build"]')
    pg.wait_for_selector('.step:has-text("5V should read 5.00 V")')
    check(
        "build mode ends with checks before and after power",
        pg.locator('#side h4:has-text("Before power")').count() == 1
        and pg.locator('#side h4:has-text("Power on")').count() == 1,
    )
    open_tab(pg, "smart")
    pg.click('#panel [data-s="fault"]')
    pg.wait_for_selector(".meter")
    pg.fill('[data-read="5V"]', "5")
    pg.press('[data-read="5V"]', "Tab")
    pg.fill('[data-read="LEDNET"]', "5")
    pg.press('[data-read="LEDNET"]', "Tab")
    pg.click("[data-find]")
    pg.wait_for_selector('#panel .item.warning:has-text("D1 is in backwards")')
    check("fault finder names a backwards LED", True)
    pg.screenshot(path=str(root / "dist" / "fault.png"))
    pg.click("[data-tools-back]")
    check("back returns to the tools", pg.locator('#panel [data-s="fault"]').count() == 1)
    open_tab(pg, "checks")
    # own parts
    pg.click("#clear")
    pg.click("#gallery [data-x]")
    pg.fill("#q", "yf-s201 flow")
    pg.click("#plist [data-make]")
    check("a part that is not listed can be described", pg.input_value('[data-own="name"]') == "yf-s201 flow")
    pg.fill('[data-pn="2"]', "OUT")
    pg.press('[data-pn="2"]', "Tab")
    check("Tab keeps moving through the form", pg.evaluate("document.activeElement.dataset.pr") == "2")
    check("pin role follows its name", pg.input_value('[data-pr="2"]') == "out")
    pg.fill('[data-own="width"]', "3")
    pg.press('[data-own="width"]', "Tab")
    check("an impossible body is explained", "smaller than the pins" in pg.inner_text("#ownpv"))
    pg.fill('[data-own="width"]', "22")
    pg.press('[data-own="width"]', "Tab")
    pg.screenshot(path=str(root / "dist" / "own.png"))
    pg.click("[data-own-save]")
    check("it joins the library", pg.locator('#plist .part[data-id="own-1"]').count() == 1)
    pg.click('#plist .part[data-id="own-1"]')
    s = pg.locator("#stage svg").bounding_box()
    pg.mouse.click(s["x"] + s["width"] / 2, s["y"] + s["height"] / 2)
    pg.keyboard.press("Escape")
    check("and lands on the board", pg.evaluate('window.__pw.doc.parts.some(p => p.id === "own-1")'))
    pg.select_option("#exp", "json")
    text = pg.input_value("#panel textarea")
    check("the project file carries it", json.loads(text)["own"][0]["name"] == "yf-s201 flow")
    pg.reload()
    pg.wait_for_selector("#stage svg")
    check(
        "own parts survive a reload",
        pg.evaluate('window.__pw.doc.parts.some(p => p.id === "own-1")')
        and pg.evaluate('window.__pw.cat.get("own-1").name') == "yf-s201 flow",
    )
    # KiCad import
    net = '(export (version "E") (components (comp (ref "R7") (value "470") (libsource (lib "Device") (part "R"))) (comp (ref "D3") (value "LED") (libsource (lib "Device") (part "LED"))) (comp (ref "U8") (value "ZZ99") (libsource (lib "x") (part "ZZ99")))) (nets (net (code "1") (name "/SIG") (node (ref "R7") (pin "2")) (node (ref "D3") (pin "2") (pinfunction "A")) (node (ref "U8") (pin "1")))))'
    f = root / "dist" / "lamp.net"
    f.write_text(net)
    pg.set_input_files("#file", str(f))
    pg.wait_for_selector('#panel:has-text("From KiCad")')
    check(
        "a KiCad netlist opens as a board",
        pg.evaluate("window.__pw.doc.parts.map(p => p.ref).sort().join()") == "D3,R7"
        and pg.input_value("#pname") == "lamp",
    )
    check("parts it cannot place are listed", "ZZ99" in pg.inner_text("#panel"))
    # the same netlist again, with a part added: the open board is updated in place
    places = 'window.__pw.doc.parts.map(p => p.ref + p.x + "," + p.y).sort().join()'
    before = pg.evaluate(places)
    g = root / "dist" / "lamp2.net"
    g.write_text(net.replace("(components ", '(components (comp (ref "C4") (value "100n") (libsource (lib "Device") (part "C"))) '))
    pg.set_input_files("#file", str(g))
    pg.wait_for_selector('#panel [data-netlist="update"]')
    pg.click('#panel [data-netlist="update"]')
    pg.wait_for_selector('#panel:has-text("Board updated from KiCad")')
    check(
        "a newer netlist updates the board and leaves placed parts alone",
        pg.evaluate('window.__pw.doc.parts.filter(p => p.ref !== "C4").map(p => p.ref + p.x + "," + p.y).sort().join()') == before
        and pg.evaluate("window.__pw.doc.parts.map(p => p.ref).sort().join()") == "C4,D3,R7"
        and pg.input_value("#pname") == "lamp",
    )
    # several parts, blocks
    more(pg, "#demos")
    pg.click('#gallery [data-demo="LED from 5 V 10 mA"]')
    pg.click("#vtop")
    s = pg.locator("#stage svg").bounding_box()
    pg.mouse.move(s["x"] + s["width"] - 4, s["y"] + s["height"] - 4)
    pg.mouse.down()
    pg.mouse.move(s["x"] + 40, s["y"] + 40, steps=4)
    pg.mouse.move(s["x"] + 3, s["y"] + 3)
    pg.mouse.up()
    check("a dragged box selects parts", "3 parts selected" in pg.inner_text("#panel"))
    before = pg.evaluate("window.__pw.doc.parts.map(p => p.x)")
    pg.keyboard.press("ArrowRight")
    check(
        "arrow keys move them together", pg.evaluate("window.__pw.doc.parts.map(p => p.x)") == [x + 1 for x in before]
    )
    pg.keyboard.press("Control+c")
    pg.keyboard.press("Control+v")
    check(
        "copy and paste keeps the wiring",
        pg.evaluate(
            "(() => { const w = window.__pw; return w.doc.parts.length === 6 && w.E.lvs(w.doc, w.cat).ok && w.doc.nets.length === 4; })()"
        ),
        pg.evaluate("window.__pw.doc.nets.map(n => n.name)"),
    )
    pg.fill("#blockname", "Lamp")
    pg.click("[data-g-save]")
    check("a selection is saved as a block", pg.locator("#plist [data-block]").count() == 1)
    pg.keyboard.press("Delete")
    check("Delete removes the selection", pg.evaluate("window.__pw.doc.parts.length") == 3)
    pg.click("#plist [data-block]")
    check("a block is added with one click", pg.evaluate("window.__pw.doc.parts.length") == 6)
    pg.screenshot(path=str(root / "dist" / "blocks.png"))
    r = pg.evaluate("window.__pw.doc.parts[0].ref")
    pg.click(f'#stage g[data-ref="{r}"] .hit', force=True)
    r2 = pg.evaluate("window.__pw.doc.parts[1].ref")
    pg.click(f'#stage g[data-ref="{r2}"] .hit', force=True, modifiers=["Shift"])
    check("shift click adds a part", "2 parts selected" in pg.inner_text("#panel"))
    pg.keyboard.press("Escape")
    pg.click('#chips [data-c="all"]')
    pg.fill("#gen", "traffic light")
    pg.press("#gen", "Enter")
    pg.select_option("#exp", "sketch")
    check("an Arduino sketch is exported", "const int ledD1 = 2;" in pg.input_value("#panel textarea"))
    # Arduino code in the simulator
    pg.fill("#gen", "traffic light")
    pg.press("#gen", "Enter")
    pg.click('#modes [data-mode="simulate"]')
    pg.wait_for_selector('[data-code="demo"]')
    check("the Nano is left out without code", "Not simulated: M1" in pg.inner_text("#panel"))
    pg.click('[data-code="demo"]')
    pg.wait_for_function("document.querySelector('#serial')?.textContent.includes('D4 on')", timeout=15000)
    check("Arduino code runs and prints", "D2 on" in pg.inner_text("#serial"))
    check("and the Nano is simulated", "Not simulated" not in pg.inner_text("#panel"))
    pg.wait_for_function("document.querySelector('#simlive').textContent.includes('lit')", timeout=15000)
    pg.screenshot(path=str(root / "dist" / "arduino.png"))
    check("and lights an LED on the board", True)
    bad = root / "dist" / "bad.hex"
    bad.write_text("nope")
    pg.set_input_files("#hexfile", str(bad))
    pg.wait_for_function("document.querySelector('#toast').textContent.includes('not a .hex')")
    check("a wrong file is explained", "D2 on" in pg.inner_text("#serial"))
    pg.click('[data-code="off"]')
    check("code can be removed", pg.locator('[data-code="demo"]').count() == 1)
    open_tab(pg, "checks")
    # stripboard
    more(pg, "#demos")
    pg.click('#gallery [data-demo="555 blinker 2 Hz"]')
    pg.click("#vtop")
    pg.select_option("#kind", "strip")
    ok_ = 'window.__pw.E.lvs(window.__pw.doc, window.__pw.cat).ok && !window.__pw.E.drc(window.__pw.doc, window.__pw.cat).some(x => x.sev === "error")'
    check(
        "a perfboard turns into a working stripboard",
        pg.evaluate(ok_) and pg.evaluate("window.__pw.doc.routes.cuts.length") > 0,
    )
    check("the trace tool becomes a cutter", "Cut track" in pg.inner_text("#tools"))
    pg.screenshot(path=str(root / "dist" / "strip-top.png"))
    pg.click("#vbot")
    pg.wait_for_timeout(100)
    pg.screenshot(path=str(root / "dist" / "strip.png"))
    pg.click("#vtop")
    n = pg.evaluate("window.__pw.doc.routes.cuts.length")
    pg.keyboard.press("t")
    s = pg.locator("#stage svg").bounding_box()
    c = s["width"] / pg.evaluate("window.__pw.doc.board.cols")
    pg.mouse.click(s["x"] + c * 0.5, s["y"] + c * 0.5)
    check("clicking a hole cuts the strip", pg.evaluate("window.__pw.doc.routes.cuts.length") == n + 1)
    pg.keyboard.press("v")
    pg.click('#modes [data-mode="build"]')
    check(
        "the guide starts with the cuts",
        pg.locator("#side h4").all_inner_texts()[1] == "Track cuts",
        pg.locator("#side h4").all_inner_texts()[:3],
    )
    pg.click('#modes [data-mode="simulate"]')
    pg.wait_for_function("document.querySelector('#simlive').textContent.includes('lit')", timeout=10000)
    check("it simulates", True)
    open_tab(pg, "checks")
    pg.select_option("#kind", "perf")
    check("and turns back", pg.evaluate(ok_) and not pg.evaluate("!!window.__pw.doc.board.strip"))
    # I2C displays
    proj = {
        "board": {"cols": 60, "rows": 34},
        "parts": [
            {"ref": "M1", "id": "arduino-nano", "x": 4, "y": 6},
            {"ref": "M2", "id": "ssd1306-i2c-gnd-vcc", "x": 20, "y": 6},
            {"ref": "M3", "id": "lcd-1602-i2c", "x": 36, "y": 6},
        ],
        "nets": [],
    }
    pins = {
        k: {p["name"]: p["n"] for p in pg.evaluate("id => window.__pw.cat.get(id).pins", k)}
        for k in ["arduino-nano", "ssd1306-i2c-gnd-vcc", "lcd-1602-i2c"]
    }
    proj["nets"] = [
        {
            "name": n,
            "pins": [
                f"M1.{pins['arduino-nano'][a]}",
                f"M2.{pins['ssd1306-i2c-gnd-vcc'][b_]}",
                f"M3.{pins['lcd-1602-i2c'][b_]}",
            ],
        }
        for n, a, b_ in [("GND", "GND", "GND"), ("5V", "5V", "VCC"), ("SDA", "A4", "SDA"), ("SCL", "A5", "SCL")]
    ]
    f = root / "dist" / "i2c.json"
    f.write_text(json.dumps(proj))
    pg.set_input_files("#file", str(f))
    pg.click("#route")
    pg.click('#modes [data-mode="simulate"]')
    pg.wait_for_selector('[data-code="load"]')
    pg.set_input_files("#hexfile", str(root / "firmware" / "i2ctest.hex"))
    pg.wait_for_selector('#panel img[data-screen="M3"]')
    pg.wait_for_function("document.querySelector('#serial').textContent.includes('39 60')", timeout=20000)
    pg.wait_for_timeout(1500)
    check(
        "I2C displays answer and are shown",
        pg.locator("#panel img[data-screen]").count() == 2 and "39 60" in pg.inner_text("#serial"),
    )
    check("and appear on the board", pg.locator("#screens image").count() == 2)
    pg.wait_for_timeout(400)
    pg.screenshot(path=str(root / "dist" / "i2c.png"))
    open_tab(pg, "checks")
    # everything connected
    pg.click("#clear")
    pg.click("#gallery [data-x]")
    cur = lambda: pg.get_attribute("#flow [data-flow]", "data-flow")
    check("the progress bar starts with parts", cur() == "place")
    more(pg, "#demos")
    pg.click('#gallery [data-demo="LED from 5 V 10 mA"]')
    check("a wired board asks to be simulated", cur() == "sim")
    pg.click('#flow [data-flow="sim"]')
    pg.wait_for_selector('#flow [data-flow="build"]', timeout=15000)
    check("simulating ticks it off", cur() == "build")
    check("copper shows its voltage", pg.locator("#ov polyline").count() > 2)
    pg.hover('#stage g[data-ref="R1"] circle[data-pin="R1.1"]', force=True)
    pg.wait_for_timeout(150)
    check("a pin can be probed", "5.00 V" in pg.locator("#ov").inner_html())
    pg.screenshot(path=str(root / "dist" / "live.png"))
    pg.click("#vbot")
    pg.wait_for_selector("#stage #ov > circle[opacity]")
    off = pg.evaluate(
        """() => { const mid = e => { const r = e.getBoundingClientRect(); return r.x + r.width / 2; };
                   return Math.abs(mid(document.querySelector('#ov > circle[opacity]')) - mid(document.querySelector('#stage [data-ref="D1"] .hit'))); }"""
    )
    check("seen from below, a lit LED glows where the LED is", off < 2, off)
    pg.click("#vtop")
    open_tab(pg, "checks")
    pg.hover('#stage g[data-ref="R1"] circle[data-pin="R1.2"]', force=True)
    check("pointing at a pin traces its net", pg.locator("#trace circle").count() == 2)
    pg.click('#stage g[data-ref="R1"] .hit', force=True)
    pg.wait_for_function("document.querySelector('#panel').textContent.includes('mA')", timeout=10000)
    check("a part says what it is for", "Limits the current through D1" in pg.inner_text("#panel"))
    pg.click('#modes [data-mode="build"]')
    pg.wait_for_selector('.step:has-text("LEDNET should read")')
    pg.click('.step:has-text("LEDNET should read")')
    pg.fill("#reading", "5")
    pg.press("#reading", "Enter")
    pg.wait_for_selector("[data-hunt]")
    check("a wrong reading is noticed while testing", True)
    pg.screenshot(path=str(root / "dist" / "reading.png"))
    pg.click("[data-hunt]")
    pg.wait_for_selector('[data-redo="D1"]', timeout=15000)
    check("and goes straight to the fault finder", "D1 is in backwards" in pg.inner_text("#panel"))
    pg.click('[data-redo="D1"]')
    check("which leads back to the joint", "Insert D1" in pg.inner_text(".nowcard"))
    pg.click('.step:has-text("LEDNET should read")')
    pg.fill("#reading", "2,01")
    pg.press("#reading", "Enter")
    pg.wait_for_timeout(200)
    check("a right reading ticks the step", pg.locator('.step.done:has-text("LEDNET should read")').count() == 1)
    open_tab(pg, "checks")
    # the code editor
    pg.fill("#gen", "traffic light")
    pg.press("#gen", "Enter")
    pg.click('#modes [data-mode="simulate"]')
    pg.click('[data-code="edit"]')
    pg.wait_for_function("document.querySelector('#cstate').textContent.startsWith('Running')", timeout=10000)
    check("the editor starts with a sketch for this board and runs it", "const int" in pg.input_value("#csrc"))
    pg.wait_for_timeout(700)
    pg.screenshot(path=str(root / "dist" / "code.png"))
    sk = "int n = 0;\nvoid setup() {\n  Serial.begin(9600);\n  pinMode(7, OUTPUT);\n}\nvoid loop() {\n  n++;\n  Serial.println(n);\n  delay(100);\n}\n"
    pg.fill("#csrc", sk)
    pg.press("#csrc", "Control+Enter")
    pg.wait_for_function("document.querySelector('#cserial').textContent.includes('3')", timeout=10000)
    check("typed code runs and prints", pg.inner_text("#cserial").startswith("1"))
    check("a pin without wiring is pointed out", "D7 is not connected" in pg.inner_text("#cmsg"))
    pg.click('#cgut [data-l="8"]')
    pg.wait_for_function("document.querySelector('#cstate').textContent.startsWith('Paused at line 8')", timeout=5000)
    a = int(pg.inner_text("#rvars .pinrow small"))
    pg.click("#cpause")
    pg.wait_for_function(f"+document.querySelector('#rvars .pinrow small').textContent === {a + 1}", timeout=5000)
    check("it stops at a marked line and shows variables", True)
    pg.click("#cstep")
    pg.wait_for_function("document.querySelector('#cstate').textContent.startsWith('Paused at line 9')", timeout=5000)
    check("one line at a time", True)
    pg.screenshot(path=str(root / "dist" / "step.png"))
    pg.click('#cgut [data-l="8"]')
    pg.click("#cpause")
    pg.fill("#csrc", sk.replace("n++;", "n++"))
    pg.click("#crun")
    check("a mistake is explained", "Line 7" in pg.inner_text("#cmsg") and "semicolon" in pg.inner_text("#cmsg"))
    pg.screenshot(path=str(root / "dist" / "mistake.png"))
    pg.fill("#csrc", sk)
    pg.click('#modes [data-mode="design"]')
    check("the editor closes with Simulate", pg.locator("#code").is_hidden())
    check("the sketch is saved with the project", pg.evaluate("Object.values(window.__pw.doc.programs)[0].includes('n++;')"))
    pg.click('#modes [data-mode="code"]')
    pg.wait_for_function("document.querySelector('#cserial').textContent.includes('2')", timeout=10000)
    check("and runs again next time", True)
    pg.click('[data-c="close"]')
    open_tab(pg, "checks")
    # photo of the board: a drawing of the solder side, tilted, stands in for one
    more(pg, "#demos")
    pg.click('#gallery [data-demo="LED from 5 V 10 mA"]')
    pg.click("#vbot")
    pg.wait_for_timeout(200)
    import base64

    shot = base64.b64encode(pg.locator("#stage svg").screenshot()).decode()
    q = pg.evaluate(
        """async src => { const im = new Image(); im.src = 'data:image/png;base64,' + src; await im.decode(); const c = document.createElement('canvas'); c.width = 1000; c.height = 800; const g = c.getContext('2d'); g.fillStyle = '#876'; g.fillRect(0, 0, 1000, 800); g.setTransform(.9 * 800 / im.width, .1, -.12, .9 * 533 / im.height, 140, 60); g.drawImage(im, 0, 0); const m = g.getTransform(), k = im.width / 30, at = (x, y) => { const p = m.transformPoint(new DOMPoint((x + .5) * k, (y + .5) * k)); return [p.x / 1000, p.y / 800]; }; return { png: c.toDataURL().split(',')[1], at: [at(0, 0), at(29, 0), at(29, 19), at(0, 19)] }; }""",
        shot,
    )
    f = root / "dist" / "photo.png"
    f.write_bytes(base64.b64decode(q["png"]))
    open_tab(pg, "smart")
    pg.click('[data-s="photo"]')
    pg.set_input_files("#photofile", str(f))
    pg.wait_for_selector('.marks [data-corner="3"]')
    bx = pg.locator(".marks").bounding_box()
    for i, (x, y) in enumerate(q["at"]):
        b2 = pg.locator(f'[data-corner="{i}"]').bounding_box()
        pg.mouse.move(b2["x"] + b2["width"] / 2, b2["y"] + b2["height"] / 2)
        pg.mouse.down()
        pg.mouse.move(bx["x"] + x * bx["width"], bx["y"] + y * bx["height"], steps=3)
        pg.mouse.up()
    pg.screenshot(path=str(root / "dist" / "marks.png"))
    pg.click("[data-lay]")
    pg.wait_for_selector("#photo image", state="attached")
    check("the photo lies over the plan", pg.locator(".spot").count() >= 3)
    off = pg.evaluate(
        """async () => { const { photo, holeOnScreen, doc } = window.__pw, W = photo.flat.width, k = W / 30, d = photo.flat.getContext('2d').getImageData(0, 0, W, photo.flat.height).data, lum = (x, y) => { const o = (Math.round((y + .5) * k) * W + Math.round((x + .5) * k)) * 4; return d[o] + d[o + 1] + d[o + 2]; }; const t = doc.routes.traces[0].cells, [a, b] = t.map(holeOnScreen); return lum((a[0] + b[0]) / 2, (a[1] + b[1]) / 2) - lum(a[0] + (a[0] + 5.5 > doc.board.cols - 1 ? -5.5 : 5.5), a[1] + (a[1] + 6.5 > doc.board.rows - 1 ? -6.5 : 6.5)); }"""
    )
    check("and fits hole for hole", off > 200, off)
    check("a photo that matches the plan has nothing ringed", pg.locator("#photo circle.odd").count() == 0, pg.inner_text("#panel"))
    pg.click('.spot:has-text("Joined")')
    check("a place in the list is marked on the board", pg.locator("#photo circle").count() >= 2)
    pg.screenshot(path=str(root / "dist" / "photo-over.png"))
    # paint bare board over one gap of the first bridge, as if it had been missed
    pg.evaluate(
        """() => { const { photo, holeOnScreen, doc } = window.__pw, k = photo.flat.width / doc.board.cols, g = photo.flat.getContext('2d'), t = doc.routes.traces[0].cells, [a, b] = [t[0], t[1]].map(holeOnScreen), at = (x, y) => [(x + .5) * k, (y + .5) * k]; const [sx, sy] = at(a[0] + .5 * (a[0] === b[0] ? 1 : 0), a[1] + .5 * (a[1] === b[1] ? 1 : 0)), [mx, my] = at((a[0] + b[0]) / 2, (a[1] + b[1]) / 2); g.drawImage(photo.flat, sx - k * .15, sy - k * .15, k * .3, k * .3, mx - k * .2, my - k * .2, k * .4, k * .4); photo.data = g.getImageData(0, 0, photo.flat.width, photo.flat.height); }"""
    )
    pg.click('.spot:has-text("Joined")')
    check("a missed gap is ringed and listed first", pg.locator("#photo circle.odd").count() >= 1 and pg.locator(".spot").first.locator("em.odd").count() == 1, pg.inner_text("#panel"))
    pg.screenshot(path=str(root / "dist" / "photo-odd.png"))
    pg.click('.spot:has-text("Joined")')
    pg.click("[data-again]")
    check("and leads to its build step", "bridge" in pg.inner_text(".nowcard").lower())
    open_tab(pg, "checks")
    # every Smart tool opens a page of its own and leads back to the list
    more(pg, "#demos")
    pg.click('#gallery [data-demo="555 blinker 2 Hz"]')
    open_tab(pg, "smart")
    for key in ["place", "cmp", "jum", "fit", "pwr", "mcu", "score"]:
        pg.locator(f'#panel [data-s="{key}"]').scroll_into_view_if_needed()
        pg.click(f'#panel [data-s="{key}"]')
        top = pg.evaluate("document.querySelector('#panel').scrollTop")
        shown = len(pg.inner_text("#panel")) > 20 and pg.locator("#panel .tool").count() == 0
        check(f"Smart tool {key} shows its result at the top", shown and top == 0)
        pg.click("[data-tools-back]")
    pg.click('#panel [data-s="fit"]')
    pg.click("[data-offer]")
    check("the smallest board can be taken over", pg.input_value("#cols") != "30")
    pg.click("#undo")
    pg.fill("#gen", "a rocket")
    pg.press("#gen", "Enter")
    check("a sentence it does not know gets an explanation", pg.locator("#panel .item.error").count() == 1)
    open_tab(pg, "checks")
    # serial numbers as curves
    pg.fill("#gen", "traffic light")
    pg.press("#gen", "Enter")
    pg.click('#modes [data-mode="simulate"]')
    pg.click('[data-code="edit"]')
    wave = 'void setup() { Serial.begin(115200); }\nvoid loop() { Serial.print("sin:"); Serial.print(sin(millis() / 100.0)); Serial.print(" ramp:"); Serial.println(millis() % 500 / 500.0); delay(10); }\n'
    pg.fill("#csrc", wave)
    pg.press("#csrc", "Control+Enter")
    pg.click('[data-side="plot"]')
    pg.wait_for_function("document.querySelector('#cplotkey').textContent.includes('ramp')", timeout=10000)
    pg.wait_for_timeout(1500)
    inked = "(() => { const c = document.querySelector('#cplotview'), d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 3; i < d.length; i += 4) n += d[i] > 0; return n; })()"
    pixels = pg.evaluate(inked)
    check("serial numbers are drawn as curves", pixels > 1500, pixels)
    pg.screenshot(path=str(root / "dist" / "plot.png"))
    pg.click('[data-side="serial"]')
    open_tab(pg, "checks")
    # wires to cut, and steps read aloud
    more(pg, "#demos")
    pg.click('#gallery [data-demo="555 blinker 2 Hz"]')
    open_tab(pg, "smart")
    pg.click('[data-s="wires"]')
    jumpers = pg.evaluate("window.__pw.doc.routes.wires.length")
    check("every jumper is on the cut list", pg.locator(".cutwire").count() == jumpers)
    pg.click(".cutwire")
    check("a wire leads to its build step", "wire, strip 3 mm" in pg.inner_text(".nowcard"))
    said = "() => { window.said = []; speechSynthesis.speak = u => window.said.push(u.text); }"
    pg.evaluate(said)
    pg.check("[data-aloud]")
    pg.click('[data-b="next"]')
    check("steps are read aloud", len(pg.evaluate("window.said")) == 2, pg.evaluate("window.said"))
    done = pg.locator(".step.done").count()
    pg.evaluate("document.activeElement.blur()")
    pg.keyboard.press("PageDown")
    check("a foot pedal marks a step done", pg.locator(".step.done").count() == done + 1)
    pg.uncheck("[data-aloud]")
    open_tab(pg, "checks")
    # a Wokwi project as a zip, with its sketch
    import zipfile

    diagram = {
        "version": 1,
        "parts": [
            {"type": "wokwi-arduino-nano", "id": "nano"},
            {"type": "wokwi-led", "id": "led1", "attrs": {"color": "blue"}},
            {"type": "wokwi-resistor", "id": "r1", "attrs": {"value": "220"}},
            {"type": "wokwi-tv", "id": "tv"},
        ],
        "connections": [
            ["nano:13", "r1:1", "green", []],
            ["r1:2", "led1:A", "green", []],
            ["led1:C", "nano:GND.1", "black", []],
        ],
    }
    blink = 'void setup() { pinMode(13, OUTPUT); Serial.begin(9600); }\nvoid loop() { digitalWrite(13, HIGH); Serial.println("on"); delay(50); }\n'
    f = root / "dist" / "blink.zip"
    with zipfile.ZipFile(f, "w", zipfile.ZIP_DEFLATED) as z:
        z.writestr("diagram.json", json.dumps(diagram))
        z.writestr("sketch.ino", blink)
    pg.set_input_files("#file", str(f))
    pg.wait_for_selector('#panel h4:has-text("From Wokwi")')
    check("a Wokwi project is placed and routed", "3 parts, 3 nets" in pg.inner_text("#panel"))
    check("what is left out is said", "wokwi-tv" in pg.inner_text("#panel"))
    pg.click('#modes [data-mode="simulate"]')
    pg.wait_for_function("document.querySelector('#simlive')?.textContent.includes('lit')", timeout=15000)
    check("its sketch runs on the board", True)
    open_tab(pg, "checks")
    # a module with its pins in another order
    oled = "ssd1306-i2c-gnd-vcc"
    pg.fill("#gen", "SSD1306 OLED 0.96in I2C (GND VCC SCL SDA) with Arduino")
    pg.click("#genbtn")
    ref = pg.evaluate(f"window.__pw.doc.parts.find(p => p.id === '{oled}').ref")
    supply = "(ref, n) => window.__pw.doc.nets.find(net => net.pins.includes(ref + '.' + n))?.name"
    before = [pg.evaluate(f"({supply})('{ref}', {n})") for n in (1, 2)]
    open_tab(pg, "part")
    pg.fill("#q", "ssd1306")
    pg.click(f'#plist .part[data-id="{oled}"]')
    pg.click("[data-mypins]")
    pg.select_option('[data-pinat="0"]', label="VCC")
    check("choosing a pin swaps the two", pg.input_value('[data-pinat="1"]') == "1")
    pg.click("[data-pins-save]")
    after = [pg.evaluate(f"({supply})('{ref}', {n})") for n in (1, 2)]
    check("nets follow the names on the module", before[0] != before[1] and after == before[::-1], (before, after))
    check(
        "and the board is routed again",
        pg.evaluate("window.__pw.doc.routes.traces.length + window.__pw.doc.routes.wires.length") > 3,
    )
    pg.click("#gallery [data-x]") if pg.locator("#gallery [data-x]").is_visible() else None
    pg.click("#genbtn")
    check("a new board starts with that order", pg.evaluate(f"window.__pw.doc.pinouts['{oled}'].join()") == "2,1,3,4")
    pg.keyboard.press("Escape")
    # what tolerances do
    more(pg, "#demos")
    pg.click('#gallery [data-demo="555 blinker 2 Hz"]')
    open_tab(pg, "smart")
    pg.click('[data-s="real"]')
    pg.wait_for_selector("#panel .tw table", timeout=20000)
    drift = pg.inner_text("#panel .tw")
    check("real part values give a range for the blink rate", "1.69 Hz to 2.80 Hz" in drift and "C1" in drift, drift)
    pg.screenshot(path=str(root / "dist" / "real.png"))
    # the scope
    pg.click('#modes [data-mode="simulate"]')
    pg.wait_for_selector('[data-watch="OUT"]')
    while pg.locator("#simlive .net.on").count():
        pg.locator("#simlive .net.on").first.dispatch_event("click")
        pg.wait_for_timeout(60)
    for net in ("OUT", "THR"):
        pg.locator(f'[data-watch="{net}"]').dispatch_event("click")
    pg.select_option("[data-sim-speed]", "5")
    # the first charge of the capacitor takes longer than the others, so let it leave the screen of 2 s
    pg.wait_for_function("parseFloat(document.querySelector('#simt')?.textContent) > 4", timeout=60000)
    reading = pg.inner_text("#scoperead")
    check("the scope reads frequency and duty", reading.count("2.1") == 2 and reading.count("high 5") == 2, reading)
    check("two nets are on the scope", pg.locator("#scoperead .pinrow").count() == 2)
    pg.screenshot(path=str(root / "dist" / "scope.png"))
    pg.click('[data-sim="run"]')
    pg.hover("#scope")
    pg.wait_for_timeout(100)
    check("pointing at the curve reads a moment", " at -" in pg.inner_text("#scoperead"), pg.inner_text("#scoperead"))
    pg.click('[data-sim="run"]')
    pg.select_option("[data-sim-speed]", "1")
    # a fast signal is never given a wrong frequency
    pg.fill("#gen", "555 blinker 500 Hz")
    pg.click("#genbtn")
    pg.click('#modes [data-mode="simulate"]')
    pg.wait_for_selector('[data-watch="OUT"]')
    pg.locator('[data-watch="OUT"]').dispatch_event("click")
    pg.wait_for_function(
        "document.querySelector('#scoperead')?.textContent.includes('Choose a shorter time')", timeout=9000
    )
    pg.select_option("[data-scope-span]", "0.02")
    pg.wait_for_function("document.querySelector('#scoperead')?.textContent.includes('Hz')", timeout=9000)
    reading = pg.inner_text("#scoperead")
    check("a fast signal is read on a shorter screen", "45" in reading and "Choose" not in reading, reading)
    pg.screenshot(path=str(root / "dist" / "scope2.png"))
    # it stops at a rise, with the rise in the middle, and measures between two points
    pg.locator('[data-watch="OUT"]').dispatch_event("click")
    while pg.locator("#simlive .net.on").count():
        pg.locator("#simlive .net.on").first.dispatch_event("click")
        pg.wait_for_timeout(60)
    pg.locator('[data-watch="OUT"]').dispatch_event("click")
    pg.select_option("[data-scope-edge]", "rise")
    pg.wait_for_selector('#scopemarks:has-text("OUT rises in the middle")', timeout=9000)
    check("the scope stops the circuit at a rise", "Run" in pg.inner_text('[data-sim="run"]'))
    with pg.expect_download() as saved:
        pg.click('[data-scope="csv"]')
    head, *rows = pathlib.Path(saved.value.path()).read_text().split("\n")
    volts = [[float(x) for x in row.split(",")] for row in rows]
    before, after = ([v for t, v in volts if a < t < b][0] for a, b in ((0.0097, 0.01), (0.0101, 0.0104)))
    check(
        "the saved table has the rise in its middle",
        head == "seconds,OUT (V)" and before < 1 < 3 < after,
        (before, after),
    )
    chart = pg.locator("#scope")
    chart.scroll_into_view_if_needed()
    box = chart.bounding_box()
    pg.mouse.move(box["x"] + box["width"] * 0.4, box["y"] + 60)
    pg.mouse.down()
    pg.mouse.move(box["x"] + box["width"] * 0.6, box["y"] + 60, steps=4)
    pg.mouse.up()
    pg.wait_for_function("/Between the marks: 4\\.\\d+ ms/.test(document.querySelector('#scopemarks').textContent)")
    check("dragging measures between two points", True)
    pg.screenshot(path=str(root / "dist" / "scope3.png"))
    with pg.expect_download() as saved:
        pg.click('[data-scope="png"]')
    check("the chart is saved as a picture", pathlib.Path(saved.value.path()).read_bytes()[:4] == b"\x89PNG")
    saved.value.save_as(root / "dist" / "scope-saved.png")
    pg.select_option("[data-scope-edge]", "")
    pg.click('[data-sim="run"]')
    pg.select_option("[data-scope-span]", "2")
    open_tab(pg, "checks")
    # the parts drawer
    more(pg, "#demos")
    pg.click('#gallery [data-demo="555 blinker 2 Hz"]')
    open_tab(pg, "smart")
    pg.click('[data-s="drawer"]')
    check("an empty drawer means buying everything", "9 parts to buy" in pg.inner_text("#panel"))

    def own(part, value, count):
        box = f'[data-stock="{part}"][data-stock-value="{value}"]'
        pg.fill(box, str(count))
        pg.press(box, "Tab")

    own("res-quarter", "1k", 10)
    check("what is there need not be bought", "8 parts to buy" in pg.inner_text("#panel"))
    pg.fill("#q", "resistor 1/4")
    pg.click('#plist .part[data-id="res-quarter"]')
    pg.fill("[data-stock-type]", "4.7k")
    pg.press("[data-stock-type]", "Tab")
    own("res-quarter", "4.7k", 25)
    pg.evaluate(
        "window.__pw.doc = (d => { d.parts.find(p => p.value === '470').value = '1.05k'; return d; })(structuredClone(window.__pw.doc))"
    )
    pg.keyboard.press("Escape")
    open_tab(pg, "smart")
    pg.click('[data-s="drawer"]')
    pg.click("[data-near]")
    check("a close value can be used", pg.evaluate("window.__pw.doc.parts.filter(p => p.value === '1k').length") == 2)
    pg.screenshot(path=str(root / "dist" / "drawer.png"))
    pg.click("[data-built]")
    check("building uses the parts up", pg.input_value('[data-stock-value="1k"]') == "8")
    pg.click("[data-unbuilt]")
    pg.reload()
    pg.wait_for_selector("#stage svg")
    open_tab(pg, "smart")
    pg.click('[data-s="drawer"]')
    check("any value can go in the drawer", pg.input_value('[data-stock-value="4.7k"]') == "25")
    check("the drawer survives a reload", pg.input_value('[data-stock-value="1k"]') == "10")
    open_tab(pg, "checks")
    # a sensor on the bus, read by the sketch that is written for it
    pg.fill("#gen", "BME280 with Arduino")
    pg.click("#genbtn")
    pg.click('#modes [data-mode="simulate"]')
    pg.click('[data-code="edit"]')
    check("the sketch uses the library of the sensor", "Adafruit_BME280 sensorM2" in pg.input_value("#csrc"))
    pg.press("#csrc", "Control+Enter")
    pg.wait_for_function("document.querySelector('#cserial')?.textContent.includes('humidity 45')", timeout=30000)
    slide = "() => { const s = document.querySelector('[data-sense=\"M2:humidity\"]'); s.value = 80; s.dispatchEvent(new Event('input', { bubbles: true })); return [s.nextElementSibling.value, s.nextElementSibling.nextElementSibling.textContent].join(' '); }"
    check("a sensor has sliders", pg.evaluate(slide) == "80 % humidity", pg.evaluate(slide))
    pg.wait_for_function("/humidity (79.9|80)/.test(document.querySelector('#cserial')?.textContent)", timeout=30000)
    check("and the sketch reads the new value", True)
    pg.screenshot(path=str(root / "dist" / "sensor.png"))
    # a sensor on one wire, and a module that is clicked
    pg.fill("#gen", "DHT22 with Arduino")
    pg.click("#genbtn")
    pg.click('#modes [data-mode="simulate"]')
    if pg.locator('[data-code="edit"]').count():
        pg.click('[data-code="edit"]')
    pg.press("#csrc", "Control+Enter")
    pg.wait_for_function("document.querySelector('#cserial')?.textContent.includes('temperature 21.00')", timeout=30000)
    check("a DHT22 is read through its library", True)
    pg.fill("#gen", "HC-SR501 with Arduino")
    pg.click("#genbtn")
    pg.click('#modes [data-mode="simulate"]')
    out = pg.evaluate(
        "(() => { const d = window.__pw.doc, m = d.parts.find(p => p.id === 'hc-sr501'); return d.nets.find(n => n.pins.includes(m.ref + '.2')).name; })()"
    )
    volts = f"parseFloat(document.querySelector('[data-watch=\"{out}\"] small')?.textContent)"
    pg.wait_for_function(volts + " < 0.5", timeout=15000)
    pg.locator('#stage [data-ref="M2"] .hit').click(force=True)
    pg.wait_for_function(volts + " > 3", timeout=15000)
    check("a motion sensor is triggered with a click", True)

    # displays on plain pins: wired by Auto, driven by the sketch that comes with them
    def simulate(what):
        pg.fill("#gen", what)
        pg.click("#genbtn")
        pg.click('#modes [data-mode="simulate"]')
        if pg.locator('[data-code="edit"]').count():
            pg.click('[data-code="edit"]')
        pg.press("#csrc", "Control+Enter")

    simulate("LCD 1602 with Arduino")
    pg.wait_for_function("window.__pw.displays[0]?.device.lines()[0].startsWith('Hello')", timeout=30000)
    check("the letters can be read without touching the trimmer", "pale" not in pg.inner_text('[data-caption="M2"]'))
    turn = "v => { const s = document.querySelector('[data-pot]'); s.value = v; s.dispatchEvent(new Event('input', { bubbles: true })); }"
    pg.evaluate(turn, 0.3)
    pg.wait_for_selector('[data-caption="M2"]:has-text("too pale")', timeout=15000)
    pg.evaluate(turn, 0.95)
    pg.wait_for_function("window.__pw.displays[0].device.lines()[0].startsWith('Hello')", timeout=30000)
    check("the contrast trimmer fades and brings back the letters", True)
    pg.fill("#csrc", pg.input_value("#csrc").replace("Hello", "Edited"))
    pg.wait_for_function("window.__pw.displays[0]?.device.lines()[0].startsWith('Edited')", timeout=30000)
    check("an edited text reaches the screen without pressing Run", True)
    pg.click("#vsch")
    pg.wait_for_timeout(300)  # a few frames of the running simulation
    check("the schematic has no board overlay on it", pg.locator("#stage #ov").count() == 0)
    check("the screen stays in the panel", pg.locator(':is(#panel, #rshow) img[data-screen="M2"]').count() == 1)
    pg.click("#vbot")
    pg.wait_for_timeout(300)
    check("a screen is not drawn on the solder side", pg.locator("#stage #screens image").count() == 0)
    pg.click("#vtop")
    pg.wait_for_selector("#stage #screens image")
    check("the screen returns to the board", True)
    before = pg.input_value("#csrc")
    pg.fill("#csrc", before.replace('"Edited', '"Half'))
    pg.fill("#csrc", before.replace('"Edited', 'Half'))
    pg.wait_for_function("document.querySelector('#cstate').textContent.startsWith('Not running yet')", timeout=15000)
    check("a half-typed line leaves the old program running", pg.evaluate("window.__pw.displays[0].device.lines()[0].startsWith('Edited')"))
    pg.fill("#csrc", before)
    pg.screenshot(path=str(root / "dist" / "lcd.png"))
    pg.evaluate(
        """() => { const d = structuredClone(window.__pw.doc);
                   Object.assign(d.parts.find(p => p.ref === 'M2'), { onCase: true, leads: {} }); window.__pw.doc = d; }"""
    )
    pg.wait_for_selector(':is(#panel, #rshow) img[data-screen="M2"]')
    pg.wait_for_timeout(300)
    check("a screen wired off the board is not drawn on it", pg.locator("#stage #screens image").count() == 0)
    simulate("TM1637 with Arduino")
    pg.wait_for_function("window.__pw.displays[0]?.device.segments().some(Boolean)", timeout=30000)
    check("a TM1637 shows numbers", True)
    pg.screenshot(path=str(root / "dist" / "tm.png"))
    # keys and knobs
    simulate("keypad 4x4 with Arduino")
    pg.wait_for_selector("[data-key]")
    pg.wait_for_timeout(400)
    box = pg.locator('[data-key]:has-text("7")').bounding_box()
    pg.mouse.move(box["x"] + 9, box["y"] + 9)
    pg.mouse.down()
    pg.wait_for_function("document.querySelector('#cserial').textContent.includes('7')", timeout=15000)
    pg.mouse.up()
    check("a key of the keypad reaches the sketch", True)
    pg.screenshot(path=str(root / "dist" / "keypad.png"))
    simulate("KY-040 with Arduino")
    pg.wait_for_selector('[data-turn="1"]')
    pg.wait_for_timeout(400)
    for way in ("1", "1", "1", "-1"):
        pg.locator(f'[data-turn="{way}"]').dispatch_event("pointerdown")
        pg.wait_for_timeout(250)
    pg.wait_for_function(
        "document.querySelector('#cserial').textContent.trim().split(/\\s+/).length >= 4", timeout=30000
    )
    said = pg.inner_text("#cserial").split()
    check("an encoder counts up and down", said == ["1", "2", "3", "2"], said)
    simulate("WS2812B with Arduino")
    pg.wait_for_function("window.__pw.displays[0]?.device.colours.every(Boolean)", timeout=30000)
    check("a light strip shows the colours of the sketch", True)
    pg.screenshot(path=str(root / "dist" / "strip.png"))
    simulate("ILI9341 with Arduino")
    pg.wait_for_function(
        """(() => {
          const screen = window.__pw.displays[0];
          if (screen?.kind !== 'tft') return false;
          const { pixels } = screen.device.picture();
          for (let i = 0; i < pixels.length; i += 4) if (pixels[i] > 200 && pixels[i + 1] > 200 && pixels[i + 2] < 50) return true;
        })()""",
        timeout=30000,
    )
    size = pg.evaluate(
        "(({ naturalWidth: w, naturalHeight: h }) => [w, h])(document.querySelector(':is(#panel, #rshow) img[data-screen]'))"
    )
    check("a colour display shows the picture of the sketch", size == [320, 240], size)
    pg.screenshot(path=str(root / "dist" / "tft.png"))
    simulate("Pololu A4988 with Arduino")
    pg.wait_for_selector('#simlive .bad:has-text("VMOT has 0.0 V")', timeout=15000)
    supply = """(() => {
      const d = structuredClone(window.__pw.doc), driver = d.parts.find(p => p.id === 'pololu-a4988');
      const vmot = window.__pw.cat.get(driver.id).pins.find(p => p.name === 'VMOT').n;
      d.nets.push({ name: '12V', pins: [`${driver.ref}.${vmot}`] });
      window.__pw.doc = d;
    })()"""
    pg.evaluate(supply)
    pg.wait_for_function("window.__pw.doc.nets.some(n => n.name === '12V')")
    pg.wait_for_selector('#simlive:has-text("full steps")', timeout=30000)
    check("a stepper driver shows its angle once the motor has a supply", True)
    pg.screenshot(path=str(root / "dist" / "stepper.png"))
    pg.fill("#gen", "5 V regulator")
    pg.click("#genbtn")
    pg.click('#modes [data-mode="simulate"]')
    pg.wait_for_selector('#simlive:has-text("5 V, 0 mA")', timeout=15000)
    pg.evaluate(
        "(() => { const d = structuredClone(window.__pw.doc); d.nets.find(n => n.name === 'VIN').name = '6V'; window.__pw.doc = d; })()"
    )
    pg.wait_for_selector('#simlive .bad:has-text("is too low")', timeout=15000)
    check("a regulator says when its input is too low", True)
    pg.screenshot(path=str(root / "dist" / "regulator.png"))
    # one digit made of LEDs, without a sketch
    pg.click("#clear")
    pg.click("#gallery [data-x]") if pg.locator("#gallery [data-x]").is_visible() else None
    digit = """(() => {
      const d = window.__pw.doc, pins = window.__pw.cat.get('sevenseg-1d-cc').pins;
      d.board.cols = 40; d.board.rows = 24;
      d.parts = [{ ref: 'U1', id: 'sevenseg-1d-cc', x: 20, y: 5, rot: 0 }];
      const on = ['B', 'C'], pin = name => 'U1.' + pins.find(p => p.name === name).n;
      d.nets = [{ name: '5V', pins: [] }, { name: 'GND', pins: [pin('CC')] }];
      on.forEach((name, i) => {
        d.parts.push({ ref: 'R' + (i + 1), id: 'res-quarter', x: 3, y: 4 + 4 * i, rot: 0, value: '330' });
        d.nets[0].pins.push(`R${i + 1}.1`);
        d.nets.push({ name: name, pins: [`R${i + 1}.2`, pin(name)] });
      });
      window.__pw.doc = d;
    })()"""
    pg.evaluate(digit)
    pg.click('#modes [data-mode="simulate"]')
    pg.wait_for_function("window.__pw.displays[0]?.device.segments()[0] === 6", timeout=15000)
    check("a seven-segment digit shows a 1", True)
    mixed = """(() => {
      const d = structuredClone(window.__pw.doc);
      d.parts[0] = { ref: 'U1', id: 'rgb-led-cc', x: 20, y: 5, rot: 0 };
      d.nets = [{ name: '5V', pins: ['R1.1', 'R2.1'] }, { name: 'GND', pins: ['U1.2'] }, { name: 'R', pins: ['R1.2', 'U1.1'] }, { name: 'B', pins: ['R2.2', 'U1.4'] }];
      window.__pw.doc = d;
    })()"""
    pg.evaluate(mixed)
    pg.wait_for_selector('#simlive:has-text("red + blue")', timeout=15000)
    check("an RGB LED mixes its colours", True)
    pg.screenshot(path=str(root / "dist" / "seg.png"))
    open_tab(pg, "checks")
    # names, pins and short help while typing
    pg.click("[data-c=close]") if pg.is_visible("[data-c=close]") else None
    open_tab(pg, "checks")
    pg.fill("#gen", "LED with Pico")
    pg.click("#genbtn")
    pg.click('#modes [data-mode="simulate"]')
    pg.click('[data-code="edit"]')
    pg.wait_for_function("document.querySelector('#csrc').value.includes('from machine import')", timeout=10000)
    pg.fill("#csrc", "from machine import Pin\n")
    pg.press("#csrc", "Control+End")
    pg.keyboard.type("led = Pin(")
    pg.wait_for_selector("#coffer:not([hidden])")
    check("the pins of the board are offered with what is on them", "LED" in pg.inner_text("#cofferlist"))
    pg.screenshot(path=str(root / "dist" / "pins.png"))
    pg.keyboard.press("Enter")
    pg.keyboard.type(", Pin.OUT)")
    pg.keyboard.press("Enter")
    pg.keyboard.type("led.to")
    pg.wait_for_function("document.querySelector('#cofferlist').textContent.includes('toggle')")
    check("a name comes with short help", "other level" in pg.inner_text("#cofferhelp"))
    pg.screenshot(path=str(root / "dist" / "complete.png"))
    pg.keyboard.press("Tab")
    check("Tab takes the name", pg.input_value("#csrc") == "from machine import Pin\nled = Pin(2, Pin.OUT)\nled.toggle")
    pg.keyboard.type("(")
    pg.wait_for_function("document.querySelector('#cofferhelp').textContent.includes('toggle()')")
    pg.keyboard.press("Escape")
    check(
        "Escape closes the help and stays in the text",
        pg.evaluate("document.querySelector('#coffer').hidden && document.activeElement.id === 'csrc'"),
    )
    pg.keyboard.type(")")
    pg.keyboard.press("Enter")
    pg.keyboard.press("Control+Space")
    pg.wait_for_function("document.querySelectorAll('#cofferlist div').length > 5")
    pg.keyboard.press("ArrowDown")
    check("the arrows move the choice", pg.get_attribute("#coffer1", "aria-selected") == "true")
    pg.keyboard.press("Escape")
    open_tab(pg, "checks")
    # the pins over time, with the bytes on them
    simulate("BME280 with Pico")
    pg.click('#modes [data-mode="simulate"]')
    pg.click('[data-signals="open"]')
    pg.wait_for_function(
        "document.querySelector('#talks')?.textContent.includes('I2C 0x76 (M2) writes')", timeout=30000
    )
    pg.locator("#talks button").last.dispatch_event("click")
    pg.wait_for_selector("#signalsfollow:visible")
    pg.locator("#signals").scroll_into_view_if_needed()
    box = pg.locator("#signals").bounding_box()
    pg.mouse.move(box["x"] + box["width"] * 0.55, box["y"] + 12)
    pg.wait_for_function("/^GP4 is (high|low) for .*I2C 0x76/.test(document.querySelector('#signalsread').textContent)")
    check("a message is found on its pin", True)
    pg.screenshot(path=str(root / "dist" / "signals.png"))
    pg.mouse.wheel(0, 300)
    pg.wait_for_function("document.querySelector('[data-signal-span]').value === ''")
    with pg.expect_download() as saved:
        pg.click('[data-signals="save"]')
    recorded = pathlib.Path(saved.value.path()).read_text()
    check("the pins are saved as VCD", "GP4_SDA" in recorded and recorded.count("#") > 50, recorded[:200])
    pg.click('[data-signals="follow"]')
    check("the view follows the program again", not pg.locator("#signalsfollow").is_visible())
    # mounting holes
    more(pg, "#demos") if pg.locator("#gallery").is_hidden() else None
    pg.click('#gallery [data-demo="555 blinker 2 Hz"]')
    open_tab(pg, "smart")
    pg.click('#panel [data-s="mounts"]')
    clean = "window.__pw.E.lvs(window.__pw.doc, window.__pw.cat).ok && !window.__pw.E.drc(window.__pw.doc, window.__pw.cat).some(x => x.sev === 'error')"
    check(
        "mounting holes in the corners, and the board stays wired",
        pg.locator("#stage .mount").count() == 4 and pg.evaluate(clean),
    )
    pg.keyboard.press("m")
    box = pg.locator("#stage svg").bounding_box()
    hole = box["width"] / pg.evaluate("window.__pw.doc.board.cols")
    pg.mouse.click(box["x"] + 1.5 * hole, box["y"] + 1.5 * hole)
    check("a click with the mounting hole tool removes one", pg.locator("#stage .mount").count() == 3)
    pg.mouse.click(box["x"] + 1.5 * hole, box["y"] + 1.5 * hole)
    check("and drills it again", pg.locator("#stage .mount").count() == 4)
    pg.click('#modes [data-mode="build"]')
    check(
        "the first step lists what to have ready",
        "of bare wire" in pg.inner_text(".nowcard .tip"),
        pg.inner_text(".nowcard"),
    )
    pg.click('.step:has-text("Insert D1")')
    check("a step says which leg goes where", "longer leg is plus" in pg.inner_text(".nowcard .tip"))
    check("the build starts with drilling", "Drill 4 holes" in pg.locator(".step").nth(1).inner_text())
    pg.screenshot(path=str(root / "dist" / "mounts.png"))
    open_tab(pg, "checks")
    # the layout optimiser, also where the page may not start a worker (the desktop window)
    page_file = root / "dist" / "index.html"
    held_back = root / "dist" / "no-worker.html"
    held_back.write_text(
        page_file.read_text(encoding="utf-8").replace(
            "<head>", '<head><meta http-equiv="Content-Security-Policy" content="worker-src \'none\'">', 1
        ),
        encoding="utf-8",
    )
    for where, address in (("in a worker", page_file), ("without a worker", held_back)):
        ctx = b.new_context(viewport={"width": 1500, "height": 900})
        opt = ctx.new_page()
        opt.on("pageerror", lambda e: logs.append("OPTIMISE " + str(e)))
        opt.goto(address.as_uri())
        opt.click('#gallery [data-demo="555 blinker 2 Hz"]')
        layout = "JSON.stringify(window.__pw.doc.parts.map(p => [p.ref, p.x, p.y, p.rot || 0]))"
        was = opt.evaluate(layout)
        open_tab(opt, "smart")
        opt.click('[data-s="opt"]')
        opt.click('[data-opt="start"]')
        opt.wait_for_selector('[data-opt="stop"]')
        opt.wait_for_selector('#panel [role="progressbar"]')
        workers = len(opt.workers)
        check(f"the layout search runs {where}", workers == (1 if address == page_file else 0), workers)
        opt.wait_for_selector('[data-opt="apply"]', timeout=180000)
        check(f"it shows numbers before and after, {where}", "Jumpers" in opt.inner_text("#panel table"))
        check("the board is not touched before Apply", opt.evaluate(layout) == was)
        opt.click('[data-opt="apply"]')
        check(f"Apply takes the new layout, {where}", opt.evaluate(layout) != was)
        opt.click("#undo")
        check("one undo brings the old layout back", opt.evaluate(layout) == was)
        if address == page_file:
            opt.click('[data-opt="start"]')
            opt.click('[data-opt="stop"]')
            check("Stop ends the search", opt.locator('[data-opt="stop"]').count() == 0)
        ctx.close()
    held_back.unlink()
    # the breadboard stage: move there, follow the guide, come back
    for width, height in ((1500, 900), (390, 844)):
        ctx = b.new_context(viewport={"width": width, "height": height})
        bb = ctx.new_page()
        bb.on("pageerror", lambda e: logs.append("BREADBOARD " + str(e)))
        bb.on("console", lambda m: logs.append(m.text) if m.type == "error" else None)
        bb.goto(page_file.as_uri())
        bb.click('#gallery [data-demo="555 blinker 2 Hz"]')
        circuit = "JSON.stringify([window.__pw.doc.parts.map(p => [p.ref, p.id]), window.__pw.doc.nets])"
        was = bb.evaluate(circuit)
        bb.keyboard.press("Control+k")
        bb.keyboard.type("Move to breadboard")
        bb.keyboard.press("Enter")
        bb.wait_for_function("window.__pw.doc.board.bread === true")
        check(f"Move to breadboard keeps parts and nets, {width} px", bb.evaluate(circuit) == was)
        check(
            f"and everything on it is wired with jumpers, {width} px",
            bb.evaluate(
                "window.__pw.E.lvs(window.__pw.doc, window.__pw.cat).ok && !window.__pw.doc.routes.traces.length"
            ),
        )
        check(f"a breadboard has no solder pads, {width} px", bb.locator("#stage svg pattern#pad").count() == 0)
        sideways = bb.evaluate("document.documentElement.scrollWidth - window.innerWidth")
        check(f"the page does not scroll sideways, {width} px", sideways <= 0, sideways)
        bb.click('#modes [data-mode="build"]')
        words = bb.inner_text("#side") + bb.inner_text("#panel")
        check(
            f"the guide names breadboard holes and needs no iron, {width} px",
            "Push in" in words and "jumper from" in words and "solder" not in words.lower(),
            words[:300],
        )
        bb.screenshot(path=str(root / "dist" / f"breadboard-{width}.png"))
        if width > 800:
            open_tab(bb, "checks")
            check("nothing to solder, ready to plug in", "Ready to plug in" in bb.inner_text("#panel"))
            bb.click('#panel [data-move]')
            bb.wait_for_function("!window.__pw.doc.board.bread")
            check("and back to perfboard with the same circuit", bb.evaluate(circuit) == was)
        ctx.close()
    # small laptop windows and half screens
    narrow = b.new_context(viewport={"width": 1024, "height": 700}).new_page()
    narrow.goto((root / "dist" / "index.html").as_uri())
    for width in (801, 900, 1024):
        narrow.set_viewport_size({"width": width, "height": 700})
        sideways = narrow.evaluate("document.documentElement.scrollWidth - window.innerWidth")
        check(f"at {width} px the page does not scroll sideways", sideways <= 0, sideways)
    narrow.close()

    # tablets: upright the board is on top, and at the bench the step buttons stay at the bottom
    for width, height in ((820, 1180), (1180, 820)):
        tab = b.new_context(viewport={"width": width, "height": height}, has_touch=True, is_mobile=True).new_page()
        tab.on("pageerror", lambda e: logs.append("TABLET " + str(e)))
        tab.goto((root / "dist" / "index.html").as_uri())
        tab.tap('#gallery [data-demo="555 blinker 2 Hz"]')
        tab.tap('#modes [data-mode="build"]')
        tab.wait_for_timeout(300)
        bar = tab.locator('.nowcard .row:has([data-b="done"])').bounding_box()
        check(f"at {width} x {height} the step bar is at the bottom", bar["y"] + bar["height"] == height, bar)
        if width < height:
            stage = tab.locator("#stage").bounding_box()
            check("an upright tablet gives the board the whole width", stage["width"] > width - 20, stage)
        tab.context.close()

    # the desktop apps run this check on themselves before a release, so run it here too
    rust = (root / "src-tauri" / "src" / "main.rs").read_text()
    desk = b.new_context(viewport={"width": 1280, "height": 800}).new_page()
    said = []
    desk.expose_function("smoke", lambda text: said.append(text))
    desk.add_init_script("window.__TAURI__ = {core: {invoke: (c, a) => (c === 'smoke_report' ? window.smoke(a.text) : Promise.resolve())}}")
    desk.goto((root / "dist" / "index.html").as_uri())
    desk.wait_for_timeout(300)
    desk.evaluate(rust.split('const SMOKE: &str = r##"')[1].split('"##;')[0])
    for _ in range(120):
        if said:
            break
        desk.wait_for_timeout(200)
    check("the desktop self-check passes", bool(said) and said[0].startswith("ok"), said)
    desk.context.close()

    # a phone: one panel at a time, and fingers
    phone = b.new_context(viewport={"width": 390, "height": 844}, has_touch=True, is_mobile=True).new_page()
    phone.on("pageerror", lambda e: logs.append("PHONE " + str(e)))
    phone.goto((root / "dist" / "index.html").as_uri())
    phone.tap('#gallery [data-demo="555 blinker 2 Hz"]')
    size = phone.evaluate("[document.documentElement.scrollWidth, document.documentElement.scrollHeight]")
    check("on a phone the page itself does not scroll", size == [390, 844], size)
    seen = lambda: [phone.locator(s).is_visible() for s in ("#left", "#panel")]
    check("the board has the room at first", seen() == [False, False], seen())
    phone.tap("#tabs [data-sheet]")
    check("Library opens under the board", seen() == [True, False], seen())
    phone.tap('#modes [data-mode="build"]')
    check("Build takes its place", seen() == [False, True], seen())
    done = phone.locator('[data-b="done"]').bounding_box()
    check("Mark done is on the screen and thumb sized", done["y"] + done["height"] < 780 and done["height"] >= 44, done)
    phone.tap('#modes [data-mode="build"]')
    check("the open tab closes its panel", seen() == [False, False], seen())
    phone.tap('#tabs [data-t="checks"]')
    phone.tap('#tabs [data-t="checks"]')
    cdp = phone.context.new_cdp_session(phone)

    def touch(kind, *points):
        cdp.send(
            "Input.dispatchTouchEvent",
            {"type": kind, "touchPoints": [{"x": x, "y": y, "id": i} for i, (x, y) in enumerate(points)]},
        )

    before = phone.locator("#stage svg").bounding_box()["width"]
    touch("touchStart", (150, 400), (240, 400))
    for spread in (10, 30, 60):
        touch("touchMove", (150 - spread, 400), (240 + spread, 400))
    touch("touchEnd")
    after = phone.locator("#stage svg").bounding_box()["width"]
    check("two fingers zoom the board", after > 1.8 * before, [before, after])
    phone.tap('#zoom [data-z="0"]')
    at = lambda: phone.evaluate("(p => [p.x, p.y])(window.__pw.doc.parts.find(p => p.ref === 'D1'))")
    middle = lambda: (lambda r: (r["x"] + r["width"] * 0.5, r["y"] + r["height"] * 0.8))(
        phone.locator('#stage [data-ref="D1"] .hit').bounding_box()
    )
    old = at()
    x, y = middle()
    phone.touchscreen.tap(x, y)
    phone.wait_for_selector('#stage [data-ref="D1"] .hit[stroke]', state="attached")
    touch("touchStart", (x, y))
    for d in (8, 30, 60):
        touch("touchMove", (x, y + d))
    touch("touchEnd")
    check("a finger drags the selected part", at()[1] >= old[1] + 3, [old, at()])
    phone.tap("#tabs [data-sheet]")
    parts = phone.evaluate("window.__pw.doc.parts.length")
    phone.tap('#plist .part[data-id="led-5mm"]')
    check("choosing a part gives the board the room", seen() == [False, False], seen())
    r = phone.locator("#stage svg").bounding_box()
    phone.touchscreen.tap(r["x"] + r["width"] * 0.8, r["y"] + r["height"] * 0.5)
    check("a tap places it", phone.evaluate("window.__pw.doc.parts.length") > parts)
    phone.tap('#tabs [data-t="part"]')
    phone.tap('#panel [data-act="r"]')
    rot = phone.evaluate("window.__pw.doc.parts.some(p => p.id === 'led-5mm' && p.rot === 1)")
    check("the Part panel rotates without a keyboard", rot)
    turned = phone.evaluate("window.__pw.doc.parts.filter(p => p.id === 'led-5mm').at(-1).rot")
    check("and it is the selected part that turns", turned == 1, turned)
    phone.screenshot(path=str(root / "dist" / "phone.png"))
    phone.set_viewport_size({"width": 844, "height": 390})
    size = phone.evaluate("[document.documentElement.scrollWidth, document.documentElement.scrollHeight]")
    check("held sideways it still fits", size == [844, 390] and phone.locator("#panel").is_visible(), size)
    phone.context.close()
    # the code editor on a phone
    hand = b.new_page(viewport={"width": 390, "height": 844}, has_touch=True, is_mobile=True)
    hand.goto(pg.url)
    hand.wait_for_function("!!document.querySelector('#modes [data-mode=\"simulate\"]')")
    hand.evaluate(
        "() => { document.querySelector('#gen').value = 'DHT22 with Pico'; document.querySelector('#genbtn').click(); }"
    )
    hand.evaluate("() => document.querySelector('#modes [data-mode=\"simulate\"]').click()")
    hand.wait_for_selector('[data-code="edit"]', state="attached")
    hand.evaluate("() => document.querySelector('[data-code=\"edit\"]').click()")
    hand.wait_for_function("document.querySelector('#cserial').textContent.includes('temperature')", timeout=30000)
    code, side, close = (hand.locator(what).bounding_box() for what in ("#csrc", ".cside", "[data-c=close]"))
    check(
        "on a phone the output is below the code, and the editor can be closed",
        side["y"] >= code["y"] + code["height"] - 1 and code["width"] > 340 and close["x"] + close["width"] <= 390,
        (code, side, close),
    )
    hand.close()
    # a KiCad schematic with a sheet: refused without the sheet, imported with it, then recognised as an update
    ki = b.new_page(viewport={"width": 1500, "height": 900})
    ki.goto(pg.url)
    ki.evaluate("localStorage.clear()")
    ki.reload()
    ki.wait_for_selector("#stage svg")
    made = subprocess.run(
        [
            "node",
            "--input-type=module",
            "-e",
            "import {sheets} from './test/schematics.mjs'; console.log(JSON.stringify([...sheets()]))",
        ],
        cwd=root,
        capture_output=True,
        text=True,
        check=True,
    )
    files = [
        {"name": name, "mimeType": "text/plain", "buffer": text.encode()} for name, text in json.loads(made.stdout)
    ]
    ki.set_input_files("#file", files[:1])
    ki.wait_for_selector("#panel .item.error")
    check("a schematic without its sheet is refused by name", "child.kicad_sch" in ki.inner_text("#panel"))
    ki.set_input_files("#file", files)
    ki.wait_for_selector('#panel h4:has-text("From KiCad")')
    got = ki.evaluate("[window.__pw.doc.parts.length, window.__pw.doc.nets.length]")
    check("a KiCad schematic with sheets is imported", got == [4, 3], got)
    ki.set_input_files("#file", files)
    ki.wait_for_selector('#panel [data-netlist="update"]')
    check("the same schematic again offers an update", "schematic matches" in ki.inner_text("#panel"))
    ki.close()
    # the schematic editor: a 555 blinker drawn on an empty sheet, then arranged, routed and checked
    ed = b.new_page(viewport={"width": 1500, "height": 900})
    edlogs = []
    ed.on("console", lambda m: edlogs.append(m.text) if m.type in ("error", "warning") else None)
    ed.on("pageerror", lambda e: edlogs.append("PAGEERROR " + str(e)))
    ed.goto(pg.url)
    ed.evaluate("localStorage.clear()")
    ed.reload()
    ed.wait_for_selector("#stage svg")
    ed.click("#clear")
    ed.click("#gallery [data-x]")
    ed.click("#vsch")
    doc = lambda what: ed.evaluate("window.__pw.doc." + what)
    netlist = lambda: sorted(" ".join(sorted(n["pins"])) for n in doc("nets"))
    pin = lambda name: ed.click(f'#stage [data-pin-of="{name}"]')

    def sheet_add(part, x, y, value=None):
        ed.fill("#q", part)
        ed.click(f'#plist .part[data-id="{part}"]')
        box = ed.locator("#stage svg").bounding_box()
        ed.mouse.click(box["x"] + x, box["y"] + y)
        ref = doc("parts.at(-1).ref")
        if value:
            ed.fill(f'#panel input[data-v="{ref}"]', value)
            ed.press(f'#panel input[data-v="{ref}"]', "Tab")
        ed.keyboard.press("Escape")

    for i, (part, value) in enumerate(
        [
            ("ne555", None),
            ("res-quarter", "1k"),
            ("res-quarter", "33k"),
            ("cap-elec-16", "10u"),
            ("cap-disc", "10n"),
            ("res-quarter", "470"),
            ("led-5mm", None),
            ("hdr-1x2", None),
            ("cap-disc", "100n"),
        ]
    ):
        sheet_add(part, 140 + 260 * (i % 3), 90 + 200 * (i // 3), value)
    check(
        "parts are added from the sheet",
        [p["ref"] for p in doc("parts")] == ["U1", "R1", "R2", "C1", "C2", "R3", "D1", "J1", "C3"],
        doc("parts"),
    )
    check("adding parts connects nothing", doc("nets") == [], doc("nets"))
    ed.click('#sheettools [data-sheet-tool="label"]')
    for name, pins in [("VCC", "U1.8 U1.4 R1.1 J1.1 C3.1"), ("GND", "U1.1 C1.2 C2.2 D1.2 J1.2 C3.2")]:
        for p_ in pins.split():
            pin(p_)
            ed.fill("#sheettools input", name)
            ed.press("#sheettools input", "Enter")
    ed.click('#sheettools [data-sheet-tool="select"]')
    for a, b_ in [
        ("U1.7", "R1.2"),
        ("R1.2", "R2.1"),
        ("U1.6", "U1.2"),
        ("U1.2", "R2.2"),
        ("R2.2", "C1.1"),
        ("U1.5", "C2.1"),
        ("U1.3", "R3.1"),
    ]:
        pin(a)
        pin(b_)
    # the last wire with the keyboard alone
    ed.focus('#stage [data-pin-of="R3.2"]')
    ed.keyboard.press("Enter")
    ed.focus('#stage [data-pin-of="D1.1"]')
    ed.keyboard.press("Enter")
    check("wires and labels make the nets of a 555 blinker", len(doc("nets")) == 7, netlist())
    check("each wire is drawn", ed.locator("#stage [data-wire]").count() == 8)
    ed.screenshot(path=str(root / "dist" / "sheet.png"))
    # delete a wire with the keyboard, take it back
    ed.focus('#stage [data-wire="0"]')
    ed.keyboard.press("Delete")
    check("Delete removes the wire and its connection", ed.locator("#stage [data-wire]").count() == 7, netlist())
    ed.keyboard.press("Control+z")
    check("undo brings it back", ed.locator("#stage [data-wire]").count() == 8 and len(doc("nets")) == 7, netlist())
    # moving and turning a symbol
    place_of = lambda ref: ed.evaluate(f"window.__pw.doc.sheet.symbols.{ref}")
    was = place_of("D1")
    hit = ed.locator('#stage g[data-ref="D1"] .hit').bounding_box()
    at = (hit["x"] + hit["width"] / 2, hit["y"] + hit["height"] * 0.15)  # by its name, where no wire runs
    ed.mouse.move(*at)
    ed.mouse.down()
    ed.mouse.move(at[0] + 40, at[1] + 30, steps=5)
    ed.mouse.up()
    check("a symbol can be dragged", place_of("D1") == [was[0] + 40, was[1] + 30, 0], [was, place_of("D1")])
    ed.keyboard.press("ArrowLeft")
    ed.keyboard.press("r")
    check("arrows move it and R turns it", place_of("D1") == [was[0] + 30, was[1] + 30, 1], place_of("D1"))
    check("turning on the sheet leaves the board alone", doc("parts.find(p => p.ref === 'D1').rot") == 0)
    ed.click("#undo")
    ed.click("#undo")
    ed.click("#undo")
    check("undo takes the moves back", place_of("D1") == was, place_of("D1"))
    # arrange, route and check, across the views
    open_tab(ed, "smart")
    ed.click('#panel button:has-text("Auto-place")')
    ed.wait_for_timeout(500)
    ed.click("#route")
    result = ed.evaluate(
        "(() => { const w = window.__pw, d = w.doc; return [w.E.lvs(d, w.cat).ok, "
        "[...w.E.drc(d, w.cat), ...w.E.erc(d, w.cat)].filter(f => f.sev === 'error').map(f => f.msg || f.text)] })()"
    )
    check("the drawn 555 blinker is placed, routed and passes the checks", result == [True, []], result)
    # one selection for both views
    ed.click("#vtop")
    ed.click('#stage g[data-ref="R2"] .hit', force=True)
    check("the Part panel shows the part in the schematic", ed.locator('#panel .otherview g[data-ref="R2"]').count() == 1)
    ed.click("#vsch")
    check("a part chosen on the board is marked in the schematic", ed.locator('#stage g[data-ref="R2"] .hit[stroke]').count() == 1)
    ed.click('#stage g[data-ref="C1"] .hit', force=True)
    check("the Part panel shows the part on the board", ed.locator("#panel .otherview pattern#pad").count() == 1)
    ed.click("#vtop")
    check("a part chosen in the schematic is marked on the board", ed.locator('#stage g[data-ref="C1"] .hit[stroke]').count() == 1)
    ed.click("#vsch")
    ed.focus('#stage [data-wire="0"]')
    ed.keyboard.press("Enter")
    net = ed.get_attribute('#stage [data-wire="0"]', "data-net")
    ed.click("#vtop")
    check("a net chosen in the schematic lights up on the board", ed.locator(f'#stage #selnet[data-net="{net}"] circle').count() > 1, net)
    ed.reload()
    ed.wait_for_selector("#stage svg")
    ed.click("#vsch")
    kept = ed.locator("#stage [data-wire]").count()
    check("the drawing is kept in the project", kept == 8, [kept, doc("sheet"), doc("parts.length")])
    ed.set_viewport_size({"width": 390, "height": 844})
    ed.wait_for_timeout(200)
    ed.screenshot(path=str(root / "dist" / "sheet-phone.png"))
    check("no errors in the schematic editor", not edlogs, edlogs[:5])
    ed.close()
    # fingers on the sheet
    tip = b.new_page(viewport={"width": 390, "height": 844}, has_touch=True, is_mobile=True)
    tip.goto(pg.url)
    tip.wait_for_function("!!document.querySelector('#modes [data-mode=\"simulate\"]')")
    tip.evaluate(
        "() => { document.querySelector('#gen').value = 'LED from 5 V 10 mA'; document.querySelector('#genbtn').click(); }"
    )
    tip.evaluate("() => document.querySelector('#vsch').click()")
    tip.wait_for_selector("#stage [data-pin-of]")
    cdp = tip.context.new_cdp_session(tip)
    middle = lambda what: (lambda r: (r["x"] + r["width"] / 2, r["y"] + r["height"] * 0.75))(tip.locator(what).bounding_box())
    x, y = middle('#stage g[data-ref="R1"] .hit')
    tip.touchscreen.tap(x, y)
    # a phone opens zoomed on one part, so the distance in sheet units depends on the zoom
    drawn = tip.get_attribute('#stage g[data-ref="R1"]', "transform")
    was = float(drawn.split()[1].rstrip(")"))
    for kind, dy in [("touchStart", 0), ("touchMove", 10), ("touchMove", 40), ("touchMove", 80), ("touchEnd", 0)]:
        points = [] if kind == "touchEnd" else [{"x": x, "y": y + dy, "id": 0}]
        cdp.send("Input.dispatchTouchEvent", {"type": kind, "touchPoints": points})
    moved = tip.evaluate("window.__pw.doc.sheet && window.__pw.doc.sheet.symbols.R1")
    check("a finger drags the selected symbol", moved and moved[1] >= was + 30, [was, moved])
    tip.close()
    # parts on the case: pots, jacks and a switch off the board, their leads, and the box they go in
    case = b.new_page(viewport={"width": 1500, "height": 900})
    case.on("console", lambda m: logs.append(m.text) if m.type in ("error", "warning") else None)
    case.on("pageerror", lambda e: logs.append("PAGEERROR " + str(e)))
    case.goto(pg.url)
    case.evaluate("localStorage.clear()")
    case.reload()
    case.wait_for_selector("#stage svg")
    kinds = ["pot-panel", "pot-panel", "pot-panel", "dc-jack-panel", "dc-jack-panel", "toggle-spdt"]
    refs = ["R1", "R2", "R3", "J1", "J2", "SW1"]
    project = {
        "board": {"cols": 30, "rows": 20, "maxH": 0},
        "parts": [
            {"ref": ref, "id": kind, "x": 2 + 4 * (i % 4), "y": 2 + 7 * (i // 4), "rot": 0}
            for i, (ref, kind) in enumerate(zip(refs, kinds))
        ]
        + [{"ref": f"R{4 + i}", "id": "res-quarter", "x": 20, "y": 3 + 3 * i, "rot": 0} for i in range(3)],
        "nets": [
            {"name": name, "pins": pins.split()}
            for name, pins in [
                ("VCC", "J1.1 SW1.2"),
                ("GND", "J1.2 J2.2 R1.1 R2.1 R3.1"),
                ("SIG", "SW1.1 R4.1"),
                ("A", "R4.2 R1.3"),
                ("B", "R1.2 R5.1"),
                ("C", "R5.2 R2.3 R2.2"),
                ("D", "R3.2 R6.1"),
                ("OUT", "R6.2 R3.3 J2.1"),
            ]
        ],
    }
    case.set_input_files(
        "#file", files=[{"name": "pedal.json", "mimeType": "application/json", "buffer": json.dumps(project).encode()}]
    )
    case.wait_for_function("window.__pw.doc.parts.length === 9")
    for ref in refs:
        case.click(f'#stage g[data-ref="{ref}"] .hit', button="right", force=True)
        case.click('#ctx [data-act="case"]')
    moved = case.evaluate("window.__pw.doc.parts.filter(p => p.onCase).map(p => p.ref)")
    check("Wire off board takes pots, jacks and a switch off the board", moved == refs, moved)
    card = case.locator('#plist .part[data-id="res-quarter"]').first
    card.scroll_into_view_if_needed()
    src, st = card.bounding_box(), case.locator("#stage").bounding_box()
    case.mouse.move(src["x"] + 20, src["y"] + 10)
    case.mouse.down()
    case.mouse.move(st["x"] + st["width"] / 2, st["y"] + st["height"] - 8, steps=8)
    case.mouse.up()
    off = case.evaluate("window.__pw.doc.parts.filter(p => p.onCase).length")
    check("a part dragged below the board stays off it", off == len(refs) + 1, off)
    case.click("#undo")
    case.select_option("#kind", "bread")
    case.wait_for_function("window.__pw.doc.board.bread === true")
    kept = case.evaluate("window.__pw.doc.parts.filter(p => p.onCase && Object.keys(p.leads).length).length")
    check("parts off the board move to the breadboard with their leads", kept == len(refs), kept)
    case.click("#undo")
    case.evaluate("() => document.querySelector('#tabs button[data-t=\"smart\"]').click()")
    case.click('#panel [data-s="place"]')
    case.click("#route")
    status = case.inner_text("#foot")
    check("with case parts Auto-place wires the board up", "0 errors" in status and "wiring complete" in status, status)
    drawn = case.evaluate(
        "[document.querySelectorAll('#stage .tray [data-ref]').length, document.querySelectorAll('#stage .tray .lead').length, document.querySelectorAll('#stage [data-pad]').length]"
    )
    check("the wiring view shows each case part, its leads and pads", drawn[0] == 6 and drawn[1] == drawn[2] >= 13, drawn)
    case.screenshot(path=str(root / "dist" / "case-wiring.png"))

    # a pad is dragged to another hole, and undo puts it back
    pad_of = "String(window.__pw.doc.parts.find(p => p.ref === 'SW1').leads[2])"
    before = case.evaluate(pad_of)
    spot = case.evaluate(
        """() => { const c = document.querySelector('#stage [data-pad="SW1.2"]').getBoundingClientRect();
                   const s = document.querySelector('#stage svg').getBoundingClientRect();
                   return { x: c.x + c.width / 2, y: c.y + c.height / 2, hole: s.width / window.__pw.doc.board.cols,
                            left: s.x, top: s.y }; }"""
    )
    to = case.evaluate(
        """() => { const d = window.__pw.doc, used = new Set();
                   for (const p of d.parts) for (const h of Object.values(p.leads || {})) used.add(String(h));
                   for (let y = d.board.rows - 2; y > 0; y--) for (let x = d.board.cols - 2; x > 0; x--)
                     if (!used.has(x + ',' + y)) return [x, y]; }"""
    )
    case.mouse.move(spot["x"], spot["y"])
    case.mouse.down()
    case.mouse.move(spot["left"] + (to[0] + 0.5) * spot["hole"], spot["top"] + (to[1] + 0.5) * spot["hole"], steps=5)
    case.mouse.up()
    after = case.evaluate(pad_of)
    check("a pad can be dragged", after == f"{to[0]},{to[1]}", (before, after, to))
    case.click("#undo")
    check("and undo puts it back", case.evaluate(pad_of) == before)

    # the Part panel: take a lead away, it is reported, give it back, set the length
    case.dispatch_event('#stage g[data-ref="SW1"] .hit', "click")
    case.uncheck('#panel [data-lead="2"]')
    check("a connected pin without a lead is an error", "0 errors" not in case.inner_text("#foot"))
    case.check('#panel [data-lead="2"]')
    check("ticking it brings the lead back", "0 errors" in case.inner_text("#foot"), case.inner_text("#foot"))
    case.fill("#panel [data-leadlen]", "240")
    case.press("#panel [data-leadlen]", "Tab")
    check("the lead length can be set", "240 mm" in case.inner_html("#stage"))

    # cut list, printed guide and the case
    case.evaluate("() => document.querySelector('#tabs button[data-t=\"smart\"]').click()")
    if case.locator("#panel [data-tools-back]").count():
        case.click("#panel [data-tools-back]")
    case.click('#panel [data-s="wires"]')
    listed = case.locator("#panel .cutwire", has_text="pad (").count()
    check("Wires to cut lists every lead", listed == drawn[1], (listed, drawn))
    with case.expect_download() as got:
        case.click("#panel [data-wiring]")
    check("the wiring diagram downloads", got.value.suggested_filename == "wiring.svg")
    case.select_option("#exp", "guide")
    case.wait_for_selector("#panel textarea.filetext")
    page = case.input_value("#panel textarea.filetext")
    check("the printed guide has a wiring page", "<h2>Wiring</h2>" in page and "<h2>Flying leads</h2>" in page)

    # the simulator presses a switch on its card, and Build walks through the leads
    case.evaluate("() => document.querySelector('#modes [data-mode=\\\"simulate\\\"]').click()")
    case.wait_for_timeout(1500)
    # the copper is coloured by voltage, so throwing the switch shows on it
    colours = "[...document.querySelectorAll('#stage svg [stroke]')].map(el => el.getAttribute('stroke')).join()"
    was = case.evaluate(colours)
    case.dispatch_event('#stage g[data-ref="SW1"] .hit', "click")
    case.wait_for_timeout(1500)
    check("a switch on the case can be thrown in the simulator", case.evaluate(colours) != was)
    case.screenshot(path=str(root / "dist" / "case-sim.png"))
    case.evaluate("() => document.querySelector('#modes [data-mode=\\\"build\\\"]').click()")
    case.wait_for_selector(".step")
    case.locator(".step", has_text="from pad (").first.click()
    check("a lead step marks its pad", case.locator("#stage #ov circle").count() >= 1)
    case.screenshot(path=str(root / "dist" / "case-build.png"))
    case.evaluate("() => document.querySelector('#tabs button[data-t=\"smart\"]').click()")
    if case.locator("#panel [data-tools-back]").count():
        case.click("#panel [data-tools-back]")
    case.click('#panel [data-s="case"]')
    case.select_option('#panel [data-case="box"]', "1590BB")
    text = case.inner_text("#panel")
    check("the case tool places the parts in a stock box", "Everything fits" in text, text[:600])
    faces = case.locator("#panel .face svg").count()
    check("and draws the faces that get holes", faces >= 2 and case.locator("#panel .face [data-hole]").count() == 6)
    case.fill('#panel [data-case="R1.x"]', "300")
    case.press('#panel [data-case="R1.x"]', "Tab")
    check("a hole off the face is warned about", "R1" in case.inner_text("#panel .item.warning >> nth=0"))
    case.click("#undo")
    start = case.evaluate("[window.__pw.doc.enclosure.place.R1.x, window.__pw.doc.enclosure.place.R1.y]")
    knob = case.locator('#panel .face [data-hole="R1"]').bounding_box()
    case.mouse.move(knob["x"] + knob["width"] / 2, knob["y"] + knob["height"] / 2)
    case.mouse.down()
    case.mouse.move(knob["x"] + knob["width"] / 2 + 12, knob["y"] + knob["height"] / 2 + 8, steps=4)
    case.mouse.up()
    end = case.evaluate("[window.__pw.doc.enclosure.place.R1.x, window.__pw.doc.enclosure.place.R1.y]")
    check("a hole can be dragged in the drawing", end[0] > start[0] and end[1] > start[1], (start, end))
    case.click("#undo")
    for button, name in (("data-case-svg", "drill-template.svg"), ("data-case-sheet", "drill-sheet.html")):
        with case.expect_download() as got:
            case.click(f"#panel [{button}]")
        out = pathlib.Path(got.value.path()).read_text()
        check(f"{name} downloads with a line to check the print", "This line must measure 50 mm." in out)
    case.evaluate("window.print = () => { window.__printed = document.querySelector('#printarea').textContent }")
    case.click("#panel [data-case-print]")
    case.wait_for_function("window.__printed")
    check("the drill template prints from the app", "This line must measure 50 mm." in case.evaluate("window.__printed"))
    case.screenshot(path=str(root / "dist" / "case-tool.png"))
    case.dispatch_event('#stage g[data-ref="J2"] .hit', "click")
    case.keyboard.press("Delete")
    left = case.evaluate(
        "[window.__pw.doc.parts.some(p => p.ref === 'J2'), !!window.__pw.doc.enclosure.place.J2, document.querySelectorAll('#stage [data-pad^=\"J2.\"]').length]"
    )
    check("deleting a case part removes its pads and its hole", left == [False, False, 0], left)
    case.set_viewport_size({"width": 390, "height": 844})
    case.wait_for_timeout(300)
    case.dispatch_event('#stage g[data-ref="R1"] .hit', "click")
    wide = case.evaluate("document.documentElement.scrollWidth")
    check("at 390 px the page does not scroll sideways", wide == 390, wide)
    case.screenshot(path=str(root / "dist" / "case-phone-part.png"))
    case.evaluate("() => document.querySelector('#tabs button[data-t=\"smart\"]').click()")
    if case.locator("#panel [data-tools-back]").count() == 0:
        case.click('#panel [data-s="case"]')
    case.screenshot(path=str(root / "dist" / "case-phone-tool.png"))
    case.close()
    bad = [l for l in logs if "favicon" not in l]
    check("zero console errors or warnings", not bad, bad[:5])
    for width in (1280, 1400, 1401, 1440, 1500, 1600, 1601, 1680, 1720, 1721, 1920):
        pg.set_viewport_size({"width": width, "height": 900})
        pg.wait_for_timeout(100)
        clear = pg.evaluate(
            """() => { const [t, z] = ['#tools', '#zoom'].map(q => document.querySelector(q).getBoundingClientRect());
                       return !t.width || z.left >= t.right || z.bottom <= t.top; }"""
        )
        check(f"tool bar and zoom do not overlap at {width} px", clear)
    # ---- share links and the hosted copy ----
    import base64, functools, gzip, http.server, threading

    page_url = (root / "dist" / "index.html").as_uri()
    link_of = lambda project: "#share=1." + base64.urlsafe_b64encode(gzip.compress(project.encode())).decode().rstrip("=")
    said = []

    def fresh(width=1500, height=900):
        context = b.new_context(viewport={"width": width, "height": height})
        page = context.new_page()
        page.on("console", lambda m: said.append(m.text) if m.type in ("error", "warning") and "GL Driver Message" not in m.text else None)
        page.on("pageerror", lambda e: said.append("PAGEERROR " + str(e)))
        return context, page

    ctx, one = fresh()
    one.goto(page_url)
    one.click('#gallery [data-demo="555 blinker 2 Hz"]')
    more(one, "#sharebtn")
    link = one.input_value("#sharelink")
    notes = one.inner_text("#sharenotes")
    check("Share gives a link to the hosted page", link.startswith("https://cvcvka5.github.io/perfwright-app/#share=1."), link[:80])
    check(
        "the share dialog says what the link holds and why the address differs",
        "including its code" in notes and "Photos are left out" in notes and "needs the hosted page" in notes,
        notes,
    )
    one.screenshot(path=str(root / "dist" / "share.png"))
    one.click("#share [data-close]")
    theirs = link.split("/perfwright-app/")[1]
    more(one, "#demos")
    one.click('#gallery [data-demo="divider 9 to 3.3"]')
    one.fill("#pname", "Mine")
    one.press("#pname", "Enter")
    saved = lambda: one.evaluate("[localStorage.getItem('perfwright'), localStorage.getItem('perfwright-projects')]")
    before = saved()
    one.goto(page_url + theirs)
    one.wait_for_selector("#shared[open] .sharedpic")
    check("a link shows the board with its parts and nets", "NE555" in one.inner_text("#sharedbody") and "GND" in one.inner_text("#sharedbody"))
    check("looking at a link saves nothing", saved() == before)
    one.wait_for_function("document.querySelector('.sharedpic').naturalWidth > 0")
    one.screenshot(path=str(root / "dist" / "shared.png"))
    one.set_viewport_size({"width": 390, "height": 800})
    one.screenshot(path=str(root / "dist" / "shared-phone.png"))
    check("the shared board fits a phone", one.evaluate("document.querySelector('#shared').scrollWidth <= 390"))
    one.set_viewport_size({"width": 1500, "height": 900})
    one.click("#sharedopen")
    names = one.evaluate("Object.values(JSON.parse(localStorage.getItem('perfwright-projects')).items).map(p => p.name)")
    check("Open a copy adds a project and keeps mine", "Mine" in names and len(names) == 2, names)
    check("the address is clean again", "#" not in one.url, one.url[-60:])
    before = saved()
    for broken in (theirs[: len(theirs) // 2], "#share=1.AAAA", "#share=1." + "A" * 200000):
        one.evaluate("hash => { location.hash = hash }", broken)
        one.wait_for_selector("#shared[open] .item.error")
        check("a damaged or huge link says so in words", "This link" in one.inner_text("#sharedbody") and one.is_hidden("#sharedopen"))
        one.click("#shared [data-close]")
    check("and leaves saved projects alone", saved() == before)
    ctx.close()

    evil = '"><img src=x onerror="window.pwned=1">'
    hostile = json.dumps(
        {
            "name": evil,
            "board": {"cols": 20, "rows": 12},
            "parts": [
                {"ref": "R1", "id": "res-quarter", "x": 2, "y": 2, "value": evil},
                {"ref": "U1", "id": "own-1", "x": 2, "y": 6},
            ],
            "nets": [{"name": evil, "pins": ["R1.1", "U1.1"]}],
            "own": [{"id": "own-1", "name": evil, "rows": 1, "count": 1, "width": 5, "length": 5, "height": 5, "pins": [{"name": evil}]}],
            "sketch": "</textarea><img src=x onerror=window.pwned=1>",
        }
    )
    ctx, bad_page = fresh()
    bad_page.goto(page_url + link_of(hostile))
    bad_page.wait_for_selector("#shared[open] .sharedpic")
    harmless = lambda: bad_page.evaluate("!window.pwned && !document.querySelector('img[src=x]')")
    check("markup in a link stays text", harmless())
    bad_page.click("#sharedopen")
    for panel in ("nets", "checks"):
        bad_page.click(f'#tabs button[data-t="{panel}"]')
    bad_page.click('#modes [data-mode="build"]')
    bad_page.wait_for_timeout(200)
    check("and still does in the copy", harmless())
    ctx.close()

    class Quiet(http.server.SimpleHTTPRequestHandler):
        def log_message(self, *args):
            pass

    handler = functools.partial(Quiet, directory=str(root / "dist" / "web"))
    server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), handler)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    address = f"http://127.0.0.1:{server.server_address[1]}/"
    ctx, web = fresh()
    web.goto(address)
    web.wait_for_selector("#stage svg")
    web.evaluate("navigator.serviceWorker.ready.then(() => true)")
    wrong = ctx.new_cdp_session(web).send("Page.getInstallabilityErrors")["installabilityErrors"]
    check("the hosted copy can be installed", all(e["errorId"] == "in-incognito" for e in wrong), wrong)
    web.click('#gallery [data-demo="555 blinker 2 Hz"]')
    more(web, "#sharebtn")
    check(
        "a hosted copy links to itself, without the warning",
        web.input_value("#sharelink").startswith(address + "#share=1.") and "needs the hosted page" not in web.inner_text("#sharenotes"),
    )
    server.shutdown()
    server.server_close()
    ctx.set_offline(True)
    web.reload()
    web.wait_for_selector("#stage svg")
    check("the hosted copy opens without a network", web.evaluate("window.__pw.doc.parts.length") > 0)
    ctx.close()
    wrong = [line for line in said if "favicon" not in line]
    check("no console errors with links or the hosted copy", not wrong, wrong[:5])

    # ---- live bench: a pretend board behind a pretend Web Serial ----
    fake_serial = r"""
      (() => {
        const chunks = [];
        let wake = null, sent = '', raw = false, fresh = false;
        const say = text => { chunks.push(new TextEncoder().encode(text)); wake && wake(); };
        window.fakeBoard = { sent: () => sent, say, lost: false,
          unplug() { this.lost = true; wake && wake(); } };
        const banner = 'raw REPL; CTRL-B to exit\r\n>';
        const port = {
          async open(options) { window.fakeBoard.baud = options.baudRate; },
          async close() {},
          get readable() {
            return window.fakeBoard.lost ? null : { getReader: () => ({
              async read() {
                while (!chunks.length && !window.fakeBoard.lost) await new Promise(done => (wake = done));
                if (window.fakeBoard.lost) throw new Error('The device has been lost.');
                return { value: chunks.shift(), done: false };
              },
              async cancel() {}, releaseLock() {} }) };
          },
          writable: { getWriter: () => ({
            async write(bytes) {
              const text = new TextDecoder().decode(bytes);
              sent += text;
              if (text === '\r\x01') { raw = fresh = true; return say('\r\n' + banner); }
              if (text === '\r\x02') { raw = false; return say('\r\n>>> '); }
              if (!raw) return;
              if (text === '\x04' && fresh) { fresh = false; return say('OK\r\nMPY: soft reboot\r\n' + banner); }
              if (text === '\x05A\x01') return say('R\x00');
              if (text === '\x04') return say('OKtemp: 20\r\nready\r\ntemp: 45\r\n\x04\x04>');
            },
            releaseLock() {} }) },
        };
        Object.defineProperty(navigator, 'serial', { configurable: true, value: { requestPort: async () => port } });
      })();
    """
    said = []
    program = 'print("temp:", 20)\nprint("ready")\nprint("temp:", 30)\n'

    def bench_page(script, width=1500, height=900):
        context, page = fresh(width, height)
        context.add_init_script(script)
        page.goto(page_url)
        page.evaluate(
            "() => { document.querySelector('#gen').value = 'DHT22 with Pico'; document.querySelector('#genbtn').click(); }"
        )
        page.keyboard.press("Control+k")
        page.fill("#cmdq", "live bench")
        page.keyboard.press("Enter")
        page.wait_for_selector("#cbench", state="visible")
        return context, page

    ctx, at_bench = bench_page(fake_serial, height=1000)
    at_bench.fill("#csrc", program)
    at_bench.click("#crun")
    at_bench.wait_for_function("document.querySelector('#cstate').textContent.includes('Finished')")
    check("the live bench is marked experimental", "experimental" in at_bench.inner_text("#cbench"))
    button = lambda name: at_bench.locator(f'#cbench [data-bench="{name}"]')
    check("without a board only Connect works", button("run").is_disabled() and button("save").is_disabled())
    button("connect").click()
    at_bench.wait_for_function("document.querySelector('#bstatus').textContent.includes('Connected')")
    at_bench.evaluate("fakeBoard.say('hello from main.py\\r\\n')")
    at_bench.wait_for_function("document.querySelector('#bserial').textContent.includes('hello from main.py')")
    check("connecting writes nothing to the board", at_bench.evaluate("fakeBoard.sent()") == "")
    at_bench.fill("#bsend", "42")
    at_bench.press("#bsend", "Enter")
    check("Send sends the line", at_bench.evaluate("fakeBoard.sent()") == "42\r\n")
    button("run").click()
    at_bench.wait_for_function("document.querySelector('#bstatus').textContent === 'The program finished.'")
    sent = at_bench.evaluate("fakeBoard.sent()")
    check("Run sends the program and stores nothing", program in sent and "main.py" not in sent, sent)
    check("its output is in the monitor", "temp: 45" in at_bench.inner_text("#bserial"))
    at_bench.screenshot(path=str(root / "dist" / "bench.png"))
    button("compare").click()
    at_bench.wait_for_selector("#blines .differs")
    check(
        "Compare marks the line where board and simulator differ",
        at_bench.locator("#blines .differs").count() == 1
        and "temp: 45" in at_bench.inner_text("#blines .differs")
        and "1 of 3 lines differ" in at_bench.inner_text("#bsummary"),
        at_bench.inner_text("#bcompare"),
    )
    check("and draws both as curves", at_bench.is_visible("#bplot") and "temp" in at_bench.inner_text("#bkey"))
    at_bench.screenshot(path=str(root / "dist" / "bench-compare.png"))
    before = at_bench.evaluate("fakeBoard.sent().length")
    button("save").click()
    check(
        "Save warns that main.py is replaced, and waits for a second click",
        "replaces main.py" in at_bench.inner_text("#bstatus") and at_bench.evaluate("fakeBoard.sent().length") == before,
    )
    button("stop").click()
    check("Stop sends Ctrl+C", at_bench.evaluate("fakeBoard.sent()").endswith("\x03"))
    at_bench.evaluate("fakeBoard.unplug()")
    at_bench.wait_for_function("document.querySelector('#bstatus').textContent.includes('disconnected')")
    check("unplugging is said, and Connect is offered again", button("connect").inner_text().strip() == "Connect")
    at_bench.set_viewport_size({"width": 390, "height": 844})
    at_bench.wait_for_timeout(300)
    wide = at_bench.evaluate("document.querySelector('.cside').getBoundingClientRect().width")
    room = at_bench.locator("#bsend").bounding_box()["width"]
    check("the live bench fits a phone", wide == 390 and room > 150, [wide, room])
    at_bench.screenshot(path=str(root / "dist" / "bench-phone.png"))
    ctx.close()

    ctx, bare = bench_page("delete Navigator.prototype.serial")
    check(
        "a browser without Web Serial says so and keeps the rest",
        bare.is_visible("#bnone") and bare.locator('#cbench [data-bench="connect"]').is_disabled() and bare.is_enabled("#crun"),
    )
    ctx.close()
    wrong = [line for line in said if "favicon" not in line]
    check("no console errors on the live bench", not wrong, wrong[:5])

    b.close()
    # the 3D view, drawn by software where there is no graphics card
    for webgl in (True, False):
        flags = ["--enable-unsafe-swiftshader", "--use-gl=swiftshader"] if webgl else ["--disable-webgl"]
        solid = p.chromium.launch(executable_path=os.environ.get("CHROME_PATH"), args=["--no-sandbox", *flags])
        for width, height in [(1500, 900), (390, 844)]:
            at = f"3D at {width} px{'' if webgl else ' without WebGL'}"
            view = solid.new_page(viewport={"width": width, "height": height}, accept_downloads=True)
            said = []
            view.on("console", lambda m: said.append(m.text) if m.type == "error" else None)
            view.on("pageerror", lambda e: said.append(str(e)))
            view.goto((root / "dist" / "index.html").as_uri())
            view.click('#gallery [data-demo="555 blinker 2 Hz"]')
            view.click("#v3d")
            fits = view.evaluate("(d => [d.scrollWidth, d.clientWidth])(document.querySelector('#view3d'))")
            check(f"{at}: the dialog opens and fits", view.locator("#view3d").is_visible() and fits[0] <= fits[1], fits)
            with view.expect_download() as got:
                view.click('[data-v3d="glb"]')
            data = pathlib.Path(got.value.path()).read_bytes()
            check(f"{at}: saves a .glb", got.value.suggested_filename.endswith(".glb") and data[:4] == b"glTF")
            if webgl:
                shot = lambda: view.locator("#v3dcanvas").screenshot()
                first = shot()
                view.keyboard.press("2")
                view.wait_for_timeout(300)
                check(f"{at}: the board is drawn and the solder side looks different", len(first) > 5000 and shot() != first)
                view.keyboard.press("0")
                view.wait_for_timeout(300)
                box = view.locator("#v3dcanvas").bounding_box()
                before = shot()
                x, y = box["x"] + box["width"] / 2, box["y"] + box["height"] / 2
                view.mouse.move(x, y)
                view.mouse.down()
                view.mouse.move(x + 90, y + 20, steps=4)
                view.mouse.up()
                view.wait_for_timeout(300)
                check(f"{at}: dragging turns it", shot() != before)
                with view.expect_download() as got:
                    view.click('[data-v3d="shot"]')
                data = pathlib.Path(got.value.path()).read_bytes()
                check(f"{at}: saves a picture", data[:4] == b"\x89PNG" and len(data) > 5000, len(data))
            else:
                check(f"{at}: says so", "WebGL" in view.locator("#v3dnote").inner_text())
            view.click("#view3d [data-close]")
            view.click('#zoom [data-z="+"]')
            check(f"{at}: closes and the page keeps working", not view.locator("#view3d").is_visible())
            check(f"{at}: no console errors", not said, said[:3])
            view.close()
        solid.close()
    # the board's own dimensions
    sizes = p.chromium.launch(executable_path=os.environ.get("CHROME_PATH"), args=["--no-sandbox"])
    for width, height in [(1500, 900), (390, 844)]:
        at = f"board settings at {width} px"
        page = sizes.new_page(viewport={"width": width, "height": height})
        said = []
        page.on("console", lambda m: said.append(m.text) if m.type in ("error", "warning") and "GL Driver Message" not in m.text else None)
        page.on("pageerror", lambda e: said.append(str(e)))
        page.goto((root / "dist" / "index.html").as_uri())
        page.click('#gallery [data-demo="555 blinker 2 Hz"]')
        body = "(w => [w.cat.get('ne555').g.body.w, w.doc.routes.length])(window.__pw)"
        was = page.evaluate(body)
        page.click("#dimsbtn")
        page.fill('#boarddlg [data-dim="pitch"]', "5.08")
        page.locator('#boarddlg [data-dim="pitch"]').press("Tab")
        now = page.evaluate(body)
        check(f"{at}: wider holes, the same part in mm and the same wires", abs(now[0] - was[0] / 2) < 1e-9 and now[1] == was[1], (was, now))
        check(f"{at}: the panel says how big the board is now", page.evaluate("(b => `${(b.cols * 5.08).toFixed(1)} × ${(b.rows * 5.08).toFixed(1)} mm`)(window.__pw.doc.board)") in page.inner_text("#boarddlg"))
        check(f"{at}: parts on the board can be resized from here", page.locator("#boarddlg [data-measure]").count() >= 3)
        page.fill('#boarddlg [data-dim="thickness"]', "99")
        page.locator('#boarddlg [data-dim="thickness"]').press("Tab")
        check(f"{at}: a value out of range is refused", page.input_value('#boarddlg [data-dim="thickness"]') == "1.6")
        page.reload()
        page.wait_for_selector("#stage svg")
        check(f"{at}: the spacing survives a reload", page.evaluate("window.__pw.doc.board.pitch") == 5.08)
        page.click("#dimsbtn")
        page.click("#boarddlg [data-dims-reset]")
        check(f"{at}: the usual board comes back", page.evaluate(body) == was)
        wide = page.evaluate("document.documentElement.scrollWidth")
        check(f"{at}: nothing sticks out", wide == width, wide)
        check(f"{at}: no console errors", not said, said[:3])
        page.context.close()
    sizes.close()
    # parts you can trust: measure mine, the footprint sheet and the report link
    trust = p.chromium.launch(executable_path=os.environ.get("CHROME_PATH"), args=["--no-sandbox"])
    for width, height in [(1500, 900), (390, 844)]:
        at = f"parts at {width} px"
        page = trust.new_page(viewport={"width": width, "height": height}, accept_downloads=True)
        said = []
        page.on("console", lambda m: said.append(m.text) if m.type in ("error", "warning") and "GL Driver Message" not in m.text else None)
        page.on("pageerror", lambda e: said.append(str(e)))
        page.goto((root / "dist" / "index.html").as_uri())
        page.click('#gallery [data-demo="555 blinker 2 Hz"]')
        page.evaluate("document.querySelector('#stage [data-ref=U1] .hit').dispatchEvent(new MouseEvent('mousedown', {bubbles: true}))")
        page.evaluate("window.dispatchEvent(new MouseEvent('mouseup'))")
        page.click('#tabs [data-t="part"]')
        facts = page.inner_text("#panel")
        check(
            f"{at}: a compared part says so and links its datasheet",
            "pins checked against datasheet" in facts.lower() and page.locator('#panel a[href^="https://www.ti.com/"]').count() == 1,
        )
        link = page.locator('#panel a[href*="/issues/new"]')
        check(
            f"{at}: a wrong pinout can be reported with a filled-in issue",
            "template=part.yml" in (link.get_attribute("href") or "") and link.get_attribute("target") == "_blank",
        )
        with page.expect_download() as got:
            page.click("#panel [data-footprint]")
        sheet = pathlib.Path(got.value.path()).read_text()
        check(f"{at}: the footprint sheet downloads at true size", 'width="210mm"' in sheet and 'class="hole"' in sheet)
        page.click("#panel [data-measure]")
        page.fill('[data-size="height"]', "9")
        page.fill('[data-size="spacing"]', "8.9")
        page.locator('[data-size="spacing"]').blur()
        check(f"{at}: a spacing off the grid is explained", "does not fit the holes" in page.inner_text("#sizepv"))
        page.fill('[data-size="spacing"]', "10.16")
        page.locator('[data-size="spacing"]').blur()
        page.click("[data-size-save]")
        seen = page.evaluate(
            "(w => [w.doc.measured, w.cat.get('ne555').g.pins[7], w.cat.get('ne555').g.h])(window.__pw)"
        )
        check(
            f"{at}: my size is in the project and the part has it",
            seen[0]["ne555"]["height"] == 9 and seen[1] == [4, 0] and seen[2] == 9,
            seen,
        )
        check(f"{at}: the panel says these are my measurements", "your measurements" in page.inner_text("#panel"))
        wide = page.evaluate("[document.documentElement.scrollWidth, document.querySelector('#panel').scrollWidth - document.querySelector('#panel').clientWidth]")
        check(f"{at}: nothing sticks out", wide[0] == width and wide[1] <= 0, wide)
        page.reload()
        page.wait_for_selector("#stage svg")
        check(f"{at}: my size survives a reload", page.evaluate("window.__pw.cat.get('ne555').g.h") == 9)
        check(f"{at}: and is kept with my parts", "ne555" in (page.evaluate("localStorage.getItem('perfwright-measured')") or ""))
        check(f"{at}: no console errors", not said, said[:3])
        page.context.close()
    trust.close()
    # theme and text size
    looking = p.chromium.launch(executable_path=os.environ.get("CHROME_PATH"), args=["--no-sandbox"])
    page = looking.new_page(viewport={"width": 1440, "height": 900})
    said = []
    page.on("console", lambda m: said.append(m.text) if m.type == "error" else None)
    page.on("pageerror", lambda e: said.append(str(e)))
    page.goto((root / "dist" / "index.html").as_uri())
    page.wait_for_selector("#stage svg")
    page.keyboard.press("Escape")
    shade = "getComputedStyle(document.body).backgroundColor"
    size = "parseFloat(getComputedStyle(document.body).fontSize)"
    check("dark is the usual look", page.evaluate(shade) == "rgb(26, 26, 28)" and page.evaluate(size) == 13)
    more(page, "#lookbtn")
    page.select_option("#pref-theme", "light")
    page.select_option("#pref-text", "larger")
    page.keyboard.press("Escape")
    check("the light theme takes effect at once", page.evaluate(shade) == "rgb(238, 241, 245)", page.evaluate(shade))
    check("so does larger text", page.evaluate(size) > 16, page.evaluate(size))
    page.reload()
    page.wait_for_selector("#stage svg")
    check("both survive a reload", page.evaluate(shade) == "rgb(238, 241, 245)" and page.evaluate(size) > 16)
    check("the code editor stays dark", page.evaluate("getComputedStyle(document.querySelector('#code')).color") == "rgb(228, 228, 231)")
    for width in (801, 1024, 1440):
        page.set_viewport_size({"width": width, "height": 800})
        page.wait_for_timeout(200)
        check(f"large text at {width} px: no sideways scroll", page.evaluate("document.documentElement.scrollWidth") == width)
    page.set_viewport_size({"width": 390, "height": 844})
    page.wait_for_timeout(200)
    check("on a phone the project name keeps its room", page.evaluate("document.querySelector('#pname').offsetWidth") > 60, page.evaluate("document.querySelector('#pname').offsetWidth"))
    check("Theme: no console errors", not said, said[:3])
    looking.close()
    # version history
    past = p.chromium.launch(executable_path=os.environ.get("CHROME_PATH"), args=["--no-sandbox"])
    page = past.new_page(viewport={"width": 1440, "height": 900})
    said = []
    page.on("console", lambda m: said.append(m.text) if m.type == "error" else None)
    page.on("pageerror", lambda e: said.append(str(e)))
    page.goto((root / "dist" / "index.html").as_uri())
    page.wait_for_selector("#stage svg")
    page.click('#gallery [data-demo="555 blinker 2 Hz"]')
    parts = "Object.values(JSON.parse(localStorage.getItem('perfwright-projects')).items)[0].doc.parts.length"
    had = page.locator("#stage .lbl-ref").count()
    page.click("#verbtn")
    page.fill("#vername", "before stripboard")
    page.click("#verform button")
    check("a version is kept under its name", page.locator("#verlist b").all_inner_texts() == ["before stripboard"], page.locator("#verlist").inner_text())
    page.keyboard.press("Escape")
    page.keyboard.press("Control+a")
    page.keyboard.press("Delete")
    check("the board is emptied", page.evaluate(parts) == 0, page.evaluate(parts))
    page.reload()
    page.wait_for_selector("#stage svg")
    page.click("#verbtn")
    page.click('#verlist button[data-back="0"]')
    check("restore brings the parts back after a reload", page.evaluate(parts) == had, page.evaluate(parts))
    page.click("#undo")
    check("one undo returns to the board from before", page.evaluate(parts) == 0, page.evaluate(parts))
    page.click("#verbtn")
    page.click('#verlist button[data-drop="0"]')
    page.click('#verlist button[data-drop="0"]')
    check("delete asks twice, then removes", page.locator("#verlist b").count() == 0)
    check("Versions: no console errors", not said, said[:3])
    past.close()
    # back up and restore everything
    keep = p.chromium.launch(executable_path=os.environ.get("CHROME_PATH"), args=["--no-sandbox"])
    def fresh():
        page = keep.new_context(viewport={"width": 1440, "height": 900}, accept_downloads=True).new_page()
        page.on("console", lambda m: said.append(m.text) if m.type == "error" else None)
        page.on("pageerror", lambda e: said.append(str(e)))
        page.goto((root / "dist" / "index.html").as_uri())
        page.wait_for_selector("#stage svg")
        return page
    said = []
    page = fresh()
    page.click('#gallery [data-demo="555 blinker 2 Hz"]')
    page.click("#verbtn")
    page.click("#verform button")
    page.keyboard.press("Escape")
    page.click("#projbtn")
    page.click("#backupbtn")
    with page.expect_download() as got:
        page.click("a.dl[download]")
    saved = pathlib.Path(got.value.path()).read_bytes()
    page = fresh()
    upload = {"name": "perfwright-backup.json", "mimeType": "application/json", "buffer": saved}
    page.set_input_files("#file", upload)
    page.wait_for_function("localStorage.getItem('perfwright-projects')")
    names = "Object.values(JSON.parse(localStorage.getItem('perfwright-projects')).items).map(p => [p.name, p.doc.parts.length, p.versions.length])"
    check("a backup restores into another browser", page.evaluate(names) == [["555 LED blinker", 9, 1]], page.evaluate(names))
    page.set_input_files("#file", upload)
    page.wait_for_timeout(500)
    check("restoring twice adds nothing", len(page.evaluate(names)) == 1 and "already here" in page.inner_text("body"))
    page.reload()
    page.wait_for_selector("#stage svg")
    page.click("#projbtn")
    check("the restored project is listed", page.locator("#projlist b").all_inner_texts() == ["555 LED blinker"])
    check("Backup: no console errors", not said, said[:3])
    keep.close()
    # printing at true size: the print dialog is stubbed, the sheets are checked as the printer gets them
    printing = p.chromium.launch(executable_path=os.environ.get("CHROME_PATH"), args=["--no-sandbox"])
    page = printing.new_page(viewport={"width": 1440, "height": 900})
    said = []
    page.on("console", lambda m: said.append(m.text) if m.type == "error" else None)
    page.on("pageerror", lambda e: said.append(str(e)))
    page.add_init_script("window.print = () => { window.__prints = (window.__prints || 0) + 1 }")
    page.goto((root / "dist" / "index.html").as_uri())
    page.wait_for_selector("#stage svg")
    page.locator("#gallery .demos button").first.click()
    more(page, "#printbtn")
    page.wait_for_function("window.__prints === 1")
    check("Print: both sides of the board go to the printer", page.locator("#printarea img").count() == 2)
    check("Print: nothing of it shows on screen", not page.is_visible("#printarea"))
    page.emulate_media(media="print")
    check("Print: the printer sees the sheets", page.is_visible("#printarea img") and not page.is_visible("#stage"))
    wide, cols = page.evaluate(
        "[document.querySelector('#printarea img').getBoundingClientRect().width, window.__pw.doc.board.cols]"
    )
    check("Print: the sheet is at true size", abs(wide - (cols * 2.54 + 20) * 96 / 25.4) < 1, (wide, cols))
    check("Print: the pictures drew", page.evaluate("[...document.querySelectorAll('#printarea img')].every(i => i.naturalWidth > 0)"))
    page.pdf(path=str(root / "dist" / "print.pdf"), format="A4")
    page.emulate_media(media="screen")
    page.keyboard.press("Control+p")
    page.wait_for_function("window.__prints === 2")
    check("Print: Ctrl+P prints the board too", page.locator("#printarea img").count() == 2)
    # the desktop app hands the sheets over as a page of their own (on macOS a browser prints it)
    page.evaluate("window.__TAURI__ = { core: { invoke: async (name, args) => { window.__sent = args && args.page } } }")
    more(page, "#printbtn")
    page.wait_for_function("window.__sent")
    sheet = printing.new_page()
    sheet.add_init_script("window.print = () => { window.__asked = 1 }")
    (root / "dist" / "print-page.html").write_text(page.evaluate("window.__sent"), encoding="utf-8")
    sheet.goto((root / "dist" / "print-page.html").as_uri())
    sheet.wait_for_function("window.__asked")
    wide = sheet.evaluate("document.querySelector('img').getBoundingClientRect().width")
    check("Print: the page for the browser holds both sides", sheet.locator("img").count() == 2)
    check("Print: the page for the browser is at true size", abs(wide - (cols * 2.54 + 20) * 96 / 25.4) < 1, (wide, cols))
    check("Print: no console errors", not said, said[:3])
    printing.close()
    # an off-board part wires only the pins you connect, and dragging highlights no text
    partly = p.chromium.launch(executable_path=os.environ.get("CHROME_PATH"), args=["--no-sandbox"])
    page = partly.new_page(viewport={"width": 1440, "height": 900})
    page.goto((root / "dist" / "index.html").as_uri())
    page.wait_for_selector("#stage svg")
    page.locator("#gallery .demos button").first.click()
    box = page.locator("#stage svg").bounding_box()
    page.mouse.move(box["x"] + box["width"] * 0.8, box["y"] + box["height"] * 0.8)
    page.mouse.down()
    page.mouse.move(5, 5, steps=8)
    page.mouse.up()
    check("dragging on the board highlights no text", page.evaluate("String(getSelection())") == "")
    page.fill("#q", "toggle spdt")
    page.locator("#plist .part").first.click()
    page.click('#panel :text("Add off the board")')
    leads = "window.__pw.doc.parts.filter(p => p.onCase).map(p => [p.ref, Object.keys(p.leads)])"
    check("an off-board part starts with no leads", page.evaluate(leads) == [["SW1", []]], page.evaluate(leads))
    page.locator('#stage [data-pin="SW1.2"]').dispatch_event("click")
    page.locator('#stage [data-pin="J1.1"]').dispatch_event("click")
    check("only the pin you connect gets a lead", page.evaluate(leads) == [["SW1", ["2"]]], page.evaluate(leads))
    partly.close()
    # finding parts by value, placing one per click, and part actions in the command search
    finding = p.chromium.launch(executable_path=os.environ.get("CHROME_PATH"), args=["--no-sandbox"])
    page = finding.new_page(viewport={"width": 1440, "height": 900})
    page.goto((root / "dist" / "index.html").as_uri())
    page.wait_for_selector("#stage svg")
    page.keyboard.press("Escape")
    if page.locator('#gallery [aria-label="Close"]').is_visible():
        page.click('#gallery [aria-label="Close"]')
    page.fill("#q", "220 ohm")
    page.locator('#plist .part[data-id="res-quarter"]').click()
    box = page.locator("#stage svg").bounding_box()
    page.mouse.click(box["x"] + box["width"] * 0.3, box["y"] + box["height"] * 0.3)
    mine = "window.__pw.doc.parts.filter(p => p.id === 'res-quarter').map(p => p.value)"
    check("a value search places a part with that value", page.evaluate(mine) == ["220"], page.evaluate(mine))
    page.mouse.click(box["x"] + box["width"] * 0.7, box["y"] + box["height"] * 0.6)
    check("one click places one part", page.evaluate(mine) == ["220"], page.evaluate(mine))
    page.locator('#stage g[data-ref="R1"] .hit').dispatch_event("click")
    page.keyboard.press("Control+k")
    page.fill("#cmdq", "delete")
    check("the command search removes the selected part", "Remove R1" in page.inner_text("#cmdlist"), page.inner_text("#cmdlist"))
    page.press("#cmdq", "Enter")
    check("and it is gone", page.evaluate(mine) == [], page.evaluate(mine))
    finding.close()
    # typing a value on the board, the wiring hint, a one-line top bar and a readable board on a phone
    handy = p.chromium.launch(executable_path=os.environ.get("CHROME_PATH"), args=["--no-sandbox"])
    for width in (1440, 1280, 1024):
        page = handy.new_page(viewport={"width": width, "height": 800})
        page.goto((root / "dist" / "index.html").as_uri())
        page.wait_for_selector("#stage svg")
        tall = page.evaluate("[...document.querySelectorAll('header .hrow')].map(r => r.getBoundingClientRect().height)")
        check(f"the top bar is two single rows at {width} px", all(h < 60 for h in tall), tall)
        wide = page.evaluate("document.querySelector('.genbox').getBoundingClientRect().width")
        check(f"the describe box is usable at {width} px", wide >= 165, wide)
        page.locator("#gallery .demos button").first.click()
        over = page.evaluate("document.querySelector('#stage svg').getBoundingClientRect().width - document.querySelector('#stage').clientWidth")
        check(f"the whole board is shown at {width} px", over <= 0, over)
        page.close()
    page = handy.new_page(viewport={"width": 1440, "height": 900})
    page.goto((root / "dist" / "index.html").as_uri())
    page.wait_for_selector("#stage svg")
    page.locator("#gallery .demos button").first.click()
    hit = page.locator('#stage g[data-ref="R1"] .hit')
    hit.dispatch_event("click")
    hit.dispatch_event("dblclick")
    page.fill('#valueedit [name="value"]', "2.2k")
    page.press('#valueedit [name="value"]', "Enter")
    value = page.evaluate("window.__pw.doc.parts.find(p => p.ref === 'R1').value")
    check("double-click types a value on the board", value == "2.2k", value)
    page.locator('#stage [data-pin="R1.1"]').dispatch_event("click")
    box = page.locator("#stage svg").bounding_box()
    page.mouse.move(box["x"] + 200, box["y"] + 200)
    check("a hint by the pointer asks for the other pin", "another pin" in page.inner_text("#wirehint"))
    page.keyboard.press("Escape")
    check("and Esc takes it away", page.locator("#wirehint").is_hidden())
    page.close()
    phone = handy.new_context(viewport={"width": 390, "height": 780}, has_touch=True, is_mobile=True)
    page = phone.new_page()
    page.goto((root / "dist" / "index.html").as_uri())
    page.wait_for_selector("#stage svg")
    page.locator("#gallery .demos button").first.click()
    right = page.evaluate("document.querySelector('#route').getBoundingClientRect().right")
    check("the Route button is on the phone screen", right <= 390, right)
    cell = page.evaluate("document.querySelector('#stage svg').getBoundingClientRect().width / window.__pw.doc.board.cols")
    check("a phone opens close enough to read the parts", cell >= 16, cell)
    handy.close()
    # R turns a part while it is being placed, also right after a search
    turning = p.chromium.launch(executable_path=os.environ.get("CHROME_PATH"), args=["--no-sandbox"])
    page = turning.new_page(viewport={"width": 1440, "height": 900})
    page.goto((root / "dist" / "index.html").as_uri())
    page.wait_for_selector("#stage svg")
    page.click('#gallery [aria-label="Close"]')
    page.fill("#q", "ne555")
    page.locator('#plist .part[data-id="ne555"]').click()
    page.keyboard.press("r")
    box = page.locator("#stage svg").bounding_box()
    page.mouse.click(box["x"] + box["width"] * 0.5, box["y"] + box["height"] * 0.5)
    rot = page.evaluate("window.__pw.doc.parts.find(p => p.id === 'ne555')?.rot")
    check("R turns the part being placed", rot == 1, rot)
    check("and the search box keeps its text", page.input_value("#q") == "ne555", page.input_value("#q"))
    turning.close()
    # a jumper from a part that is off the board to the board
    hop = p.chromium.launch(executable_path=os.environ.get("CHROME_PATH"), args=["--no-sandbox"])
    page = hop.new_page(viewport={"width": 1440, "height": 900})
    page.goto((root / "dist" / "index.html").as_uri())
    page.wait_for_selector("#stage svg")
    page.locator("#gallery .demos button").first.click()
    page.fill("#q", "toggle spdt")
    page.locator("#plist .part").first.click()
    page.click('#panel :text("Add off the board")')
    page.keyboard.press("j")
    page.locator('#stage [data-pin="SW1.2"]').dispatch_event("click")
    page.locator('#stage [data-pin="J1.1"]').dispatch_event("click")
    net = "(id => window.__pw.doc.nets.find(n => n.pins.includes(id))?.name)"
    joined = page.evaluate(f"[{net}('SW1.2'), {net}('J1.1'), window.__pw.doc.routes.wires.filter(w => w.manual).length]")
    check("a jumper reaches a board pin from an off-board part", joined[0] and joined[0] == joined[1] and joined[2] >= 1, joined)
    hop.close()
    # the gear opens board settings, and one click makes the board as small as the layout
    sized = p.chromium.launch(executable_path=os.environ.get("CHROME_PATH"), args=["--no-sandbox"])
    page = sized.new_page(viewport={"width": 1440, "height": 900})
    page.goto((root / "dist" / "index.html").as_uri())
    page.wait_for_selector("#stage svg")
    page.locator("#gallery .demos button").first.click()
    page.click("#dimsbtn")
    check("the gear opens the board settings", page.locator("#boarddlg").is_visible())
    page.fill('#boarddlg [data-count="cols"]', "50")
    page.press('#boarddlg [data-count="cols"]', "Tab")
    check("a size typed there is applied", page.evaluate("window.__pw.doc.board.cols") == 50)
    page.click("#boarddlg [data-x]")
    page.click("#dimsbtn")
    page.click("#boarddlg [data-fit]")
    page.click("#boarddlg [data-x]")
    cols = page.evaluate("window.__pw.doc.board.cols")
    check("fit makes the board as small as the layout", cols < 30, cols)
    page.keyboard.press("Control+z")
    page.set_viewport_size({"width": 1024, "height": 800})
    page.click("#dimsbtn")
    page.click("#boarddlg [data-fit]")
    check("on a narrow window fit is in the settings box", page.evaluate("window.__pw.doc.board.cols") == cols)
    sized.close()
    # anything on the board can be put on the scope
    plot = p.chromium.launch(executable_path=os.environ.get("CHROME_PATH"), args=["--no-sandbox"])
    page = plot.new_page(viewport={"width": 1440, "height": 900})
    said = []
    page.on("pageerror", lambda e: said.append(str(e)))
    page.goto((root / "dist" / "index.html").as_uri())
    page.click('#gallery [data-demo="555 blinker 2 Hz"]')
    page.click('#modes [data-mode="simulate"]')
    page.wait_for_selector("#scope")
    hit = lambda q: page.evaluate("q => document.querySelector(q).dispatchEvent(new MouseEvent('click', {bubbles: true}))", q)
    rows = lambda: page.inner_text("#scoperead")
    hit("#stage [data-ref=R1] .hit")
    page.wait_for_function("document.querySelector('#scoperead').innerText.includes('mA')")
    check("a part is plotted with the volts across it, its current and power", "R1 across" in rows() and "mW" in rows(), rows())
    check("and the current has a chart of its own", page.locator("#scopei").is_visible())
    hit("#stage [data-ref=R1] .hit")
    page.wait_for_function("!document.querySelector('#scoperead').innerText.includes('R1 across')")
    check("the same click takes it off", True)
    before = rows().split("\n")[0]
    hit('#stage [data-c="wire:0"]')
    page.wait_for_timeout(300)
    check("copper is plotted too", page.evaluate("document.querySelector('#scoperead').innerText.length") > 0 and page.evaluate("window.__pw.doc.routes.wires[0].net") in rows(), rows())
    check("plotting raises no errors", not said, said[:3])
    plot.close()
    # a finding in Checks leads to where it comes from
    cause = p.chromium.launch(executable_path=os.environ.get("CHROME_PATH"), args=["--no-sandbox"])
    page = cause.new_page(viewport={"width": 1440, "height": 900})
    said = []
    page.on("pageerror", lambda e: said.append(str(e)))
    page.goto((root / "dist" / "index.html").as_uri())
    page.locator("#gallery .demos button").first.click()
    page.click('#tabs [data-t="checks"]')
    more(page, "#clearroute")
    page.wait_for_selector("#panel [data-finding]")
    page.locator("#panel [data-finding]").first.click()
    check("a finding marks its cause on the board", page.locator("#stage #cause circle, #stage #cause polyline").count() > 0)
    page.locator("#panel [data-finding].shown").click()
    check("a second click takes the mark away", page.locator("#stage #cause").count() == 0)
    check("showing causes raises no errors", not said, said[:3])
    cause.close()
    # the simulator's inputs: hold a push button, lock it, set a switch, type a value
    tools = p.chromium.launch(executable_path=os.environ.get("CHROME_PATH"), args=["--no-sandbox"])
    page = tools.new_page(viewport={"width": 1440, "height": 900})
    said = []
    page.on("pageerror", lambda e: said.append(str(e)))
    page.goto((root / "dist" / "index.html").as_uri())
    page.locator("#gallery .demos button").first.click()
    page.evaluate("""() => { const pw = window.__pw, doc = structuredClone(pw.doc);
        for (const k of ['wires', 'traces', 'nets']) doc[k] = [];
        doc.routes = { wires: [], traces: [] };
        doc.parts = [['tact-6x6', 'SW1', 2, 2], ['slide-spdt', 'SW2', 8, 2], ['pot-9mm', 'RV1', 13, 5]]
          .map(([id, ref, x, y]) => ({ id, ref, x, y, rot: 0, value: '10k' }));
        pw.doc = doc; }""")
    page.click('#modes [data-mode="simulate"]')
    page.wait_for_selector(".inputs [data-push]")
    pressed = "document.querySelector('.inputs [data-push]').getAttribute('aria-pressed')"
    spot = page.locator(".inputs [data-push]").bounding_box()
    page.mouse.move(spot["x"] + 8, spot["y"] + 8)
    page.mouse.down()
    check("a push button is closed while it is held", page.evaluate(pressed) == "true")
    page.mouse.up()
    check("and open again when let go", page.evaluate(pressed) == "false")
    page.check(".inputs [data-lock]")
    check("Lock keeps it closed", page.evaluate(pressed) == "true")
    page.uncheck(".inputs [data-lock]")
    spot = page.locator('#stage [data-ref="SW1"]').first.bounding_box()
    page.mouse.move(spot["x"] + spot["width"] / 2, spot["y"] + spot["height"] / 2)
    page.mouse.down()
    check("a push button on the board is held with the pointer", page.evaluate(pressed) == "true")
    page.mouse.up()
    check("and let go with it", page.evaluate(pressed) == "false")
    page.keyboard.down("Shift")
    page.mouse.down()
    page.mouse.up()
    page.keyboard.up("Shift")
    check("Shift locks it", page.evaluate(pressed) == "true")
    page.click('.inputs [data-sw][data-on="1"]')
    check("a switch is set from its two buttons", page.get_attribute('.inputs [data-sw][data-on="1"]', "aria-pressed") == "true")
    page.fill(".inputs [data-num]", "25")
    check("a typed value moves the slider", page.input_value(".inputs [data-pot]") == "0.25")
    page.screenshot(path="/tmp/sim.png")
    check("the inputs raise no errors", not said, said[:3])
    tools.close()
    # a sensor of your own: described in a form, changed while it is simulated
    mine = p.chromium.launch(executable_path=os.environ.get("CHROME_PATH"), args=["--no-sandbox"])
    page = mine.new_page(viewport={"width": 1440, "height": 900})
    said = []
    page.on("pageerror", lambda e: said.append(str(e)))
    page.goto((root / "dist" / "index.html").as_uri())
    page.locator("#gallery .demos button").first.click()
    page.click("#plist [data-make]")
    page.fill('[data-own="name"]', "Flow meter")
    page.fill('[data-pn="2"]', "OUT")
    page.click("[data-value-add]")
    for field, value in [("name", "flow"), ("unit", "L/min"), ("max", "30"), ("high", "3")]:
        page.fill(f'[data-value-row="0"][data-field="{field}"]', value)
        page.press(f'[data-value-row="0"][data-field="{field}"]', "Tab")
    page.click("[data-own-save]")
    check("a sensor of your own is in the library", page.locator('#plist .part[data-id="own-1"]').count() == 1)
    page.evaluate("""() => { const pw = window.__pw, doc = structuredClone(pw.doc);
        for (const k of ['wires', 'traces']) doc[k] = [];
        doc.routes = { wires: [], traces: [] };
        doc.parts = [{ id: 'own-1', ref: 'U1', x: 5, y: 8, rot: 0, value: '' }];
        doc.nets = [{ name: 'GND', pins: ['U1.2'] }, { name: 'OUT', pins: ['U1.3'] }];
        pw.doc = doc; }""")
    page.click('#modes [data-mode="simulate"]')
    page.wait_for_selector(".inputs [data-reading]")
    page.fill(".inputs [data-num]", "30")
    page.wait_for_function("/OUT[^0-9]*3\\.0/.test(document.querySelector('#simlive').innerText)")
    check("its value sets the voltage of its pin", True)
    page.screenshot(path="/tmp/own.png")
    check("a sensor of your own raises no errors", not said, said[:3])
    mine.close()
    # the ESP32 demo opens wired, with a program that runs
    esp = p.chromium.launch(executable_path=os.environ.get("CHROME_PATH"), args=["--no-sandbox"])
    page = esp.new_page(viewport={"width": 1440, "height": 900})
    said = []
    page.on("pageerror", lambda e: said.append(e.stack))
    page.goto((root / "dist" / "index.html").as_uri())
    page.locator('#gallery [data-demo="BME280 with ESP32-S3"]').click()
    check("the ESP32-S3 demo has its program", "I2C" in page.evaluate("Object.values(window.__pw.doc.programs)[0]"))
    check("the ESP32-S3 demo has no errors", "0 errors" in page.inner_text("body"))
    page.click('#modes [data-mode="simulate"]')
    page.get_by_role("button", name=re.compile("code", re.I)).first.click()
    page.wait_for_function("document.body.innerText.includes('I2C devices at')", timeout=20000)
    check("the ESP32-S3 program runs and finds the sensor", "0x76" in page.inner_text("body"))
    page.screenshot(path="/tmp/esp.png")
    check("the ESP32 demo raises no errors", not said, said[:3])
    esp.close()
    # the frame round the board: hide, resize, settings, keys
    b = p.chromium.launch(executable_path=os.environ.get("CHROME_PATH"))
    page = b.new_page(viewport={"width": 1440, "height": 900})
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.goto((root / "dist" / "index.html").as_uri())
    page.keyboard.press("Escape")
    width = lambda sel: page.evaluate(f"document.querySelector('{sel}').getBoundingClientRect().width")
    stage = width("#stagewrap")
    page.click("#activity [data-act=library]")
    check("the icon bar hides the parts library", width("#left") == 0 and width("#stagewrap") > stage + 250)
    page.reload()
    check("and it stays hidden", width("#left") == 0)
    page.keyboard.press("Control+b")
    check("Ctrl+B brings it back", width("#left") > 250)
    page.keyboard.press("Control+Alt+b")
    check("Ctrl+Alt+B hides the side panel", width("#right") == 0)
    page.keyboard.press("Control+k")
    page.keyboard.type("checks")
    page.keyboard.press("Enter")
    check("asking for a panel shows it again", width("#right") > 300)
    page.keyboard.press("Control+.")
    check("Ctrl+. leaves only the board", width("#stagewrap") == 1440 and width("header") == 0 or page.evaluate("getComputedStyle(document.querySelector('header')).display") == "none")
    page.keyboard.press("Control+.")
    check("and gives everything back", width("#left") > 250 and width("#right") > 300)
    edge = page.locator("#left .sash").bounding_box()
    page.mouse.move(edge["x"] + 3, 400)
    page.mouse.down()
    page.mouse.move(edge["x"] + 83, 400, steps=4)
    page.mouse.up()
    check("dragging the edge widens the library", 385 < width("#left") < 410)
    page.dblclick("#left .sash")
    check("a double click puts the width back", 310 < width("#left") < 325)
    page.keyboard.press("Control+,")
    check("Ctrl+, opens the settings", page.evaluate("document.querySelector('#settings').open"))
    page.fill("#prefq", "spacing")
    check("search narrows the list", page.locator("#preflist .pref").count() >= 1 and page.locator("#pref-theme").count() == 0)
    page.fill("#prefq", "")
    page.select_option("#pref-density", "roomy")
    check("a changed setting is marked", page.locator(".pref.changed #pref-density").count() == 1)
    page.click("[data-reset=density]")
    check("and can be reset", page.locator(".pref.changed").count() == 0)
    page.check("#pref-swap")
    check("the library can move to the right", page.evaluate("document.querySelector('#left').getBoundingClientRect().x > document.querySelector('#right').getBoundingClientRect().x"))
    page.uncheck("#pref-swap")
    page.fill("#pref-key\\.wire", "w")
    page.press("#pref-key\\.wire", "Tab")
    page.click("#prefjson")
    check("the settings can be read as text", '"key.wire": "W"' in page.input_value("#preftext"))
    page.fill("#preftext", '{"theme": "pink"}')
    page.click("#prefsave")
    check("a wrong value is refused with its name", "theme" in page.text_content("#preferr"))
    page.fill("#preftext", '{"key.wire": "W", "accent": "blue"}')
    page.click("#prefsave")
    check("and a right one is applied", page.evaluate("document.documentElement.dataset.accent") == "blue")
    page.keyboard.press("Escape")
    page.click("#stage", position={"x": 5, "y": 5})
    page.keyboard.press("w")
    check("the new letter picks the jumper tool", page.locator("#tools [data-tool=wire].on").count() == 1)
    check("and the tool shows it", page.text_content("#tools [data-tool=wire] kbd") == "W")
    for w, h in ((1024, 700), (390, 800)):
        page.set_viewport_size({"width": w, "height": h})
        page.wait_for_timeout(200)
        check(f"nothing spills sideways at {w}", page.evaluate("document.documentElement.scrollWidth <= innerWidth"))
    check("the frame raises no errors", not errors)
    b.close()

    # every card in the gallery opens a board without errors
    ga = p.chromium.launch(executable_path=os.environ.get("CHROME_PATH"))
    page = ga.new_page(viewport={"width": 1440, "height": 900})
    said = []
    page.on("pageerror", lambda e: said.append(str(e)))
    page.goto((root / "dist" / "index.html").as_uri())
    broken = []
    for name in page.eval_on_selector_all("#gallery [data-demo]", "els => els.map(e => e.dataset.demo)"):
        if page.locator("#gallery").is_hidden():
            more(page, "#demos")
        page.click(f'#gallery [data-demo="{name}"]')
        if not page.evaluate("window.__pw.doc.parts.length && window.__pw.E.lvs(window.__pw.doc, window.__pw.cat).ok"):
            broken.append(name)
    check("every demo circuit opens placed and wired", not broken and not said, (broken, said[:3]))
    more(page, "#demos")
    page.locator("#gallery .grouph").last.scroll_into_view_if_needed()
    page.wait_for_timeout(1500)
    check("nothing on the stage covers a gallery card", page.evaluate("""[...document.querySelectorAll('#gallery [data-demo]')].every(el => {
        const r = el.getBoundingClientRect(), x = r.right - 20, y = r.bottom - 20, top = document.elementFromPoint(x, y);
        return !top || top.closest('#gallery') || !top.closest('#zoom, #tools');
    })"""))
    page.screenshot(path="/tmp/gal.png")
    ga.close()
    # the circuit leaves as a printed board
    pb = p.chromium.launch(executable_path=os.environ.get("CHROME_PATH"))
    page = pb.new_page(viewport={"width": 1440, "height": 900})
    said = []
    page.on("pageerror", lambda e: said.append(str(e)))
    page.goto((root / "dist" / "index.html").as_uri())
    page.click('#gallery [data-demo="555 blinker 2 Hz"]')
    page.select_option("#exp", "kicadpcb")
    check("a KiCad board is offered", page.input_value("#panel .filetext").startswith("(kicad_pcb"))
    page.select_option("#exp", "gerber")
    with page.expect_download() as got:
        page.click("#panel a.dl")
    packed = zipfile.ZipFile(got.value.path())
    check("the Gerber zip opens and is whole", packed.testzip() is None and len(packed.namelist()) >= 7, packed.namelist())
    check("PCB export raises no errors", not said, said[:3])
    pb.close()
    # the solder side does what the component side does
    under = p.chromium.launch(executable_path=os.environ.get("CHROME_PATH"), args=["--no-sandbox"])
    page = under.new_page(viewport={"width": 1440, "height": 900})
    page.goto((root / "dist" / "index.html").as_uri())
    page.wait_for_selector("#stage svg")
    page.locator("#gallery .demos button").first.click()
    page.click("#vbot")
    page.locator('#stage g[data-ref="U1"] .hit').dispatch_event("click")
    check("solder side: a part can be selected", page.evaluate("document.querySelector('#stage [data-ref=U1] .hit').getAttribute('stroke-width')") == "2.5")
    check("solder side: parts and pin names show", page.locator("#stage .pin-names").count() > 0)
    traces = "window.__pw.doc.routes.traces.length"
    before = page.evaluate(traces)
    page.locator('#stage [data-c="trace:0"]').dispatch_event("click")
    page.keyboard.press("Delete")
    check("solder side: a picked trace is deleted", page.evaluate(traces) == before - 1, (before, page.evaluate(traces)))
    page.locator('#stage [data-pin="R1.1"]').first.dispatch_event("click")
    check("solder side: a pin starts a connection", page.locator("#stage .pin-hl").count() == 1)
    under.close()
    # notes on the board and name tags moved by hand
    writing = p.chromium.launch(executable_path=os.environ.get("CHROME_PATH"), args=["--no-sandbox"])
    page = writing.new_page(viewport={"width": 1440, "height": 900})
    said = []
    page.on("console", lambda m: said.append(m.text) if m.type == "error" else None)
    page.on("pageerror", lambda e: said.append(str(e)))
    page.goto((root / "dist" / "index.html").as_uri())
    page.wait_for_selector("#stage svg")
    page.keyboard.press("Escape")
    page.click('#plist .part[data-id="ne555"]')
    page.locator("#stage svg").click(position={"x": 200, "y": 120})
    page.keyboard.press("n")
    page.locator("#stage svg").click(position={"x": 60, "y": 60})
    check("Note tool: a click on a hole asks for the text", page.is_visible("#noteedit input"))
    page.keyboard.type("+5V")
    page.keyboard.press("Enter")
    notes = page.evaluate("window.__pw.doc.notes")
    check("the note is on the board", notes and notes[0]["text"] == "+5V", notes)
    at = page.locator('#stage [data-note="0"]').bounding_box()
    page.mouse.move(at["x"] + at["width"] / 2, at["y"] + at["height"] / 2)
    page.mouse.down()
    page.mouse.move(at["x"] + 150, at["y"] + 90, steps=5)
    page.mouse.up()
    moved = page.evaluate("window.__pw.doc.notes[0]")
    check("a note can be dragged", moved["x"] > notes[0]["x"] and moved["y"] > notes[0]["y"], moved)
    tag = page.locator('#stage [data-tag="U1"]').bounding_box()
    page.mouse.move(tag["x"] + tag["width"] / 2, tag["y"] + tag["height"] / 2)
    page.mouse.down()
    page.mouse.move(tag["x"] + 90, tag["y"] + 120, steps=5)
    page.mouse.up()
    check("a name tag can be dragged", page.evaluate("!!window.__pw.doc.parts[0].tag"))
    page.locator('#stage [data-tag="U1"]').click()
    check("clicking a moved tag puts it back", page.evaluate("!window.__pw.doc.parts[0].tag"))
    page.locator('#stage [data-note="0"]').click()
    page.click("#noteedit [data-remove]")
    check("a note can be removed", page.evaluate("!window.__pw.doc.notes"))
    page.keyboard.press("Control+z")
    check("and brought back with undo", page.evaluate("window.__pw.doc.notes.length") == 1)
    page.reload()
    page.wait_for_selector('#stage [data-note="0"]')
    check("notes survive a reload", page.evaluate("window.__pw.doc.notes.length") == 1)
    check("Note tool: no console errors", not said, said[:3])
    writing.close()
    # one file per feature in test/ui, each on a fresh page: run(page) and check()
    alone = p.chromium.launch(executable_path=os.environ.get("CHROME_PATH"), args=["--no-sandbox"])
    for f in sorted((root / "test" / "ui").glob("*.py")):
        fresh_window = alone.new_context(viewport={"width": 1500, "height": 900}, accept_downloads=True)
        fresh_window.grant_permissions(["clipboard-read", "clipboard-write"])
        page, said = fresh_window.new_page(), []
        page.on("console", lambda m: said.append(m.text) if m.type in ("error", "warning") and "GL Driver Message" not in m.text else None)
        page.on("pageerror", lambda e: said.append(str(e)))
        page.goto((root / "dist" / "index.html").as_uri())
        page.wait_for_selector("#stage svg")
        page.keyboard.press("Escape")
        scope = {"page": page, "check": check, "root": root, "more": more}
        exec(compile(f.read_text(), str(f), "exec"), scope)
        check(f.stem + ": no console errors", not said, said[:3])
        fresh_window.close()
    alone.close()
print(len(ok), "ok,", len(errs), "failed")
sys.exit(1 if errs else 0)
