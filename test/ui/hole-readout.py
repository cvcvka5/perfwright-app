if page.locator("#gallery").is_visible():
    page.click("#gallery [data-x]")
page.locator("#stage svg").hover(position={"x": 200, "y": 150})
text = page.locator("#hole").inner_text()
check("the status bar names the hole under the pointer", text.startswith("(") and "," in text, text)
page.locator("#pname").hover()
check("and forgets it when the pointer leaves", page.locator("#hole").inner_text() == "")
