page.click('#plist .part[data-id="ne555"]')
page.locator("#stage svg").click(position={"x": 250, "y": 170})
page.keyboard.press("Escape")
page.locator('#stage g[data-ref="U1"] rect.hit').first.click(force=True)
wide = page.locator("#stage svg").bounding_box()["width"]
page.keyboard.press("Control+k")
page.fill("#cmdq", "zoom to the sel")
page.keyboard.press("Enter")
now = page.locator("#stage svg").bounding_box()["width"]
check("zoom to the selection enlarges the board", now > wide * 1.3, (wide, now))
