if page.locator("#gallery").is_visible():
    page.click("#gallery [data-x]")
page.fill("#gen", "traffic light")
page.press("#gen", "Enter")
page.keyboard.press("Control+k")
page.fill("#cmdq", "copy the wire list")
page.keyboard.press("Enter")
page.wait_for_selector("#toast:not([hidden])")
heard = page.inner_text("#toast")
check("the wire list is copied", heard.startswith("Wire list copied"), heard)
# the router may need no more than one jumper for this circuit
check("and holds text", "mm" in page.evaluate("async () => navigator.clipboard.readText()"))
