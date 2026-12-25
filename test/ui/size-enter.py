if page.locator("#gallery").is_visible():
    page.click("#gallery [data-x]")
page.fill("#cols", "30")
page.press("#cols", "Enter")
check("Enter applies the width", page.evaluate("window.__pw.doc.board.cols") == 30)
