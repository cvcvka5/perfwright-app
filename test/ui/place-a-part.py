page.click('#plist .part[data-id="ne555"]')
page.locator("#stage svg").click(position={"x": 200, "y": 120})
check("a part from the library lands on the board", page.evaluate("window.__pw.doc.parts.length") == 1)
