if page.locator("#gallery").is_visible():
    page.click("#gallery [data-x]")
plus, minus = page.locator('#zoom [data-z="+"]'), page.locator('#zoom [data-z="-"]')
for _ in range(20):
    if plus.is_enabled():
        plus.click()
check("zoom in turns off at the closest view", not plus.is_enabled() and minus.is_enabled())
for _ in range(20):
    if minus.is_enabled():
        minus.click()
check("zoom out turns off at the widest view", not minus.is_enabled() and plus.is_enabled())
