# a drag ends with the thing it holds: deleted from the keyboard, or let go off the board
page.keyboard.press("Escape")
page.fill("#q", "resistor")
page.locator("#plist .part").first.click()
box = page.locator("#stage svg").bounding_box()
page.mouse.click(box["x"] + 200, box["y"] + 100)
page.keyboard.press("Escape")


def centre():
    b = page.locator("#stage [data-ref]").first.bounding_box()
    return b["x"] + b["width"] / 2, b["y"] + b["height"] / 2


where = lambda: page.evaluate("window.__pw.doc.parts.map(p => [p.x, p.y])")
x, y = centre()
at = where()
page.mouse.move(x, y)
page.mouse.down()
page.mouse.move(x + 80, y + 40, steps=4)
page.mouse.move(x, 30, steps=4)
page.mouse.up()
page.mouse.move(x + 150, y + 90, steps=4)
check("a part let go off the board stays where it was", where() == at, [where(), at])
x, y = centre()
page.mouse.move(x, y)
page.mouse.down()
page.mouse.move(x + 80, y + 40, steps=4)
page.keyboard.press("Delete")
page.mouse.move(x + 100, y + 60, steps=4)
page.mouse.up()
check("a part can be deleted while it is held", page.evaluate("window.__pw.doc.parts.length") == 0)
