# the fault finder rings the probe points and colours the reading
page.click("#demos") if not page.locator("#gallery [data-demo]").first.is_visible() else None
page.click('#gallery [data-demo="divider 9 to 3.3"]')
page.wait_for_timeout(300)
page.keyboard.press("Control+k")
page.keyboard.type("Fault finder")
page.keyboard.press("Enter")
page.wait_for_selector("#panel [data-read]", timeout=20000)
box = page.locator("#panel [data-read]").first
box.click()
page.wait_for_timeout(200)
check("the two probe points are ringed", page.locator("#stage .probes circle").count() == 4)
box.fill("99")
box.press("Tab")
page.wait_for_timeout(200)
check("a wrong reading is marked", page.locator("#panel tr.read-bad").count() == 1)
