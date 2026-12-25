for x in (150, 320):
    page.click('#plist .part[data-id="ne555"]')
    page.locator("#stage svg").click(position={"x": x, "y": 170})
page.keyboard.press("Escape")
page.keyboard.press("Control+a")
page.fill("#blockname", "pair")
page.press("#blockname", "Enter")
page.click('#chips [data-c="own"]')
check("Enter in the name box saves the block", page.locator("#plist [data-block]").count() == 1)
