if page.locator("#gallery").is_visible():
    page.click("#gallery [data-x]")
page.click('#plist .part[data-id="ne555"]')
page.locator("#stage svg").click(position={"x": 200, "y": 170})
page.keyboard.press("Escape")
before = page.inner_text("#panel")
page.press("#gen", "Enter")
check("an empty box changes nothing", page.inner_text("#panel") == before and "Text to circuit" not in page.inner_text("#panel"), page.inner_text("#panel")[:80])
