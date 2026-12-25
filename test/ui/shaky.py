# a click from a hand that moves a pixel or two still selects the part
page.click('#tabs button[data-t="checks"]')
page.evaluate("document.querySelector('#gallery').hidden = true")
if not page.locator("#stage [data-ref]").count():
    page.click("#demos")
    page.click('#gallery [data-demo="555 blinker 2 Hz"]')
    page.wait_for_timeout(300)
    page.click('#tabs button[data-t="checks"]')
box = page.locator('#stage [data-ref="U1"]').first.bounding_box()
x, y = box["x"] + box["width"] / 2, box["y"] + box["height"] / 2
page.mouse.move(x, y)
page.mouse.down()
page.mouse.move(x + 2, y + 1)
page.mouse.up()
page.wait_for_timeout(200)
check("a shaky click selects", page.locator('#tabs button[data-t="part"].on').count() == 1)
