# a servo shows its arm on the board while the program runs
page.click("#demos") if not page.locator("#gallery [data-demo]").first.is_visible() else None
page.click('#gallery [data-demo="servo with Pico"]')
page.wait_for_timeout(300)
page.click('#modes [data-mode="simulate"]')
page.wait_for_selector("#stage .live-part", timeout=8000)
first = page.inner_html("#stage .live-part")
page.wait_for_timeout(1500)
check("the servo arm is drawn and moves", page.inner_html("#stage .live-part") != first)
