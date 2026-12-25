page.press("#q", "Enter")
check("Enter in an empty search picks nothing", not page.locator("#placing").is_visible())
for _ in range(2):
    page.fill("#q", "ne555")
    page.press("#q", "Enter")
check("a second Enter does not put the part back", page.locator("#placing").is_visible())
