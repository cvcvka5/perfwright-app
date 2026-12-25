if page.locator("#gallery").is_visible():
    page.click("#gallery [data-x]")
page.locator("#foot span", has_text="holes").click()
check("the size opens the board settings", page.locator("#boarddlg").is_visible())
