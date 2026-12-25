if page.locator("#gallery").is_visible():
    page.click("#gallery [data-x]")
check("top starts pressed", page.get_attribute("#vtop", "aria-pressed") == "true")
page.click("#vbot")
check("the pressed state follows", page.get_attribute("#vbot", "aria-pressed") == "true" and page.get_attribute("#vtop", "aria-pressed") == "false")
