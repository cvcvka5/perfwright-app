# the tools sit under the board, not on it
page.click("#demos") if not page.locator("#gallery [data-demo]").first.is_visible() else None
page.click('#gallery [data-demo="divider 9 to 3.3"]')
page.wait_for_timeout(400)
for view in ["#vtop", "#vsch"]:
    page.click(view)
    page.wait_for_timeout(300)
    bar = page.locator("#tools" if view == "#vtop" else "#sheettools").bounding_box()
    stage = page.locator("#stage").bounding_box()
    check(f"{view}: the tools do not cover the board", bar["y"] >= stage["y"] + stage["height"] - 1, (bar, stage))
page.click("#vtop")
