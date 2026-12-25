if page.locator("#gallery").is_visible():
    page.click("#gallery [data-x]")
for x in (80, 180, 420):
    page.click('#plist .part[data-id="ne555"]')
    page.locator("#stage svg").click(position={"x": x, "y": 170})
page.keyboard.press("Escape")
page.keyboard.press("Control+a")
page.keyboard.press("Control+k")
page.fill("#cmdq", "space evenly across")
page.keyboard.press("Enter")
xs = sorted(p["x"] for p in page.evaluate("window.__pw.doc.parts"))
check("the gaps are even", abs((xs[1] - xs[0]) - (xs[2] - xs[1])) <= 1, xs)
