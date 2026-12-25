if page.locator("#gallery").is_visible():
    page.click("#gallery [data-x]")
width = lambda: page.locator("#stage svg").bounding_box()["width"]
fit = width()
page.keyboard.press("+")
near = width()
check("plus zooms in", near > fit, (fit, near))
page.keyboard.press("-")
check("minus zooms out", width() < near)
page.keyboard.press("=")
page.keyboard.press("0")
check("0 fits the board", abs(width() - fit) < 2, (fit, width()))
