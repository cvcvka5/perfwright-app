if page.locator("#gallery").is_visible():
    page.click("#gallery [data-x]")
page.click('#plist .part[data-id="ne555"]')
page.locator("#stage svg").click(position={"x": 200, "y": 170})
page.keyboard.press("Escape")
page.click("#clear")
text = page.inner_text("#gallery .recent")
check("one part is not called parts", "1 part" in text and "1 parts" not in text, text)
