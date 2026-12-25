if page.locator("#gallery").is_visible():
    page.click("#gallery [data-x]")
page.click('#plist .part[data-id="ne555"]')
page.click('#tabs button[data-t="part"]')
page.click("#panel [data-pincopy]", timeout=5000)
page.wait_for_selector("#toast:not([hidden])")
text = page.evaluate("async () => navigator.clipboard.readText()")
rows = text.split("\n")
check("one line for each pin", len(rows) == 8 and rows[0].startswith("1\t"), text)
