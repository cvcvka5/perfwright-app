if page.locator("#gallery").is_visible():
    page.click("#gallery [data-x]")
page.evaluate("window.__pw.doc = {...window.__pw.doc, parts: [{ref: 'U1', id: 'ne555', x: 3, y: 3, rot: 0}], nets: [{name: 'A', pins: ['U1.1', 'U1.2']}]}")
page.click("#route")
text = page.inner_text("#panel")
check("one bridge is not called bridges", "1 solder bridge" in text and "1 solder bridges" not in text, text[:160])
