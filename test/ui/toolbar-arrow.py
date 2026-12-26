# A toolbar that runs off the side of a phone says so, and the arrow goes there and back.
page.set_viewport_size({"width": 844, "height": 390})
arrow = page.locator(".more-across:visible")
arrow.first.wait_for()
check("a phone held sideways shows that the toolbar goes on", arrow.count() == 1 and "rest" in arrow.get_attribute("aria-label"))
for _ in range(4):
    if "Back" in arrow.get_attribute("aria-label"):
        break
    arrow.click()
    page.wait_for_timeout(700)
check("at the end of the toolbar the arrow points back", "Back" in arrow.get_attribute("aria-label"), arrow.get_attribute("aria-label"))
arrow.click()
page.wait_for_timeout(900)
check("and goes back to the start", "rest" in arrow.get_attribute("aria-label"))
page.set_viewport_size({"width": 1500, "height": 900})
page.wait_for_timeout(300)
check("a wide window has no toolbar arrow", page.locator(".more-across:visible").count() == 0)
