for x in (150, 320):
    page.click('#plist .part[data-id="ne555"]')
    page.locator("#stage svg").click(position={"x": x, "y": 170})
page.keyboard.press("Escape")
page.keyboard.press("Control+a")
before = page.evaluate("window.__pw.doc.parts.map(p => p.rot || 0)")
page.keyboard.press("r")
after = page.evaluate("window.__pw.doc.parts.map(p => p.rot || 0)")
check("R turns everything selected", before == [0, 0] and after == [1, 1], after)
