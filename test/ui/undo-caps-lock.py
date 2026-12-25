page.click('#plist .part[data-id="ne555"]')
page.locator("#stage svg").click(position={"x": 250, "y": 170})
page.keyboard.press("Escape")
page.keyboard.press("Control+Z")  # what Caps Lock sends
check("Ctrl Z undoes with Caps Lock on", page.evaluate("window.__pw.doc.parts.length") == 0)
page.keyboard.press("Control+Y")
check("and Ctrl Y redoes", page.evaluate("window.__pw.doc.parts.length") == 1)
