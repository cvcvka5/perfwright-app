# every board tool against every view and mode: something half done is given up cleanly, and nothing changes by itself
more(page, "#demos") if not page.locator("#gallery [data-demo]").first.is_visible() else None
page.click('#gallery [data-demo="555 blinker 2 Hz"]')
page.wait_for_timeout(300)
state = lambda: page.evaluate("JSON.stringify([window.__pw.doc.parts, window.__pw.doc.nets, window.__pw.doc.routes, window.__pw.doc.notes])")
tools = page.locator("#tools [data-tool]").evaluate_all("els => els.map(e => e.dataset.tool)")
board = page.locator("#stage > svg").bounding_box()
corner = (board["x"] + board["width"] - 30, board["y"] + board["height"] - 30)
had = state()
bad = []
for tool in tools:
    for away in ["#vbot", "#vsch", '#modes [data-mode="simulate"]', '#modes [data-mode="build"]', "Escape", "#vtop"]:
        page.click("#vtop")
        page.click('#tabs button[data-t="checks"]')
        page.click(f'#tools [data-tool="{tool}"]')
        if tool in ("trace", "wire"):
            page.mouse.click(*corner)  # begin, and leave it unfinished
        if away == "Escape":
            page.keyboard.press("Escape")
        else:
            page.click(away)
        page.wait_for_timeout(60)
        if state() != had:
            bad.append((tool, away))
            page.click("#undo")
page.click("#vtop")
page.click('#tabs button[data-t="checks"]')
page.click('#tools [data-tool="select"]')
check(f"{len(tools)} tools, 6 ways out: nothing changes by itself", not bad, bad)
page.click('#tools [data-tool="wire"]')
page.mouse.click(*corner)
page.click('#tools [data-tool="trace"]')
page.mouse.click(corner[0] - 60, corner[1])
check("a jumper begun is not finished by the next tool", state() == had)
page.keyboard.press("Escape")
