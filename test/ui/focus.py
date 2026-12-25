# "Only the board" leaves the board the whole window
page.keyboard.press("Control+.")
page.wait_for_timeout(300)
box = page.locator("#stagewrap").bounding_box()
check("only the board: the board fills the window", box["height"] > 700 and box["width"] > 1400, box)
page.keyboard.press("Control+.")
page.wait_for_timeout(300)
check("and the rest comes back", page.locator("header").is_visible())
