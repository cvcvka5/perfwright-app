if page.locator("#gallery").is_visible():
    page.click("#gallery [data-x]")
page.fill("#gen", "traffic light")
page.press("#gen", "Enter")
page.click('#modes [data-mode="build"]')
page.click('.step[data-at="4"]')
page.click('[data-b="earlier"]', timeout=5000)
check("the four before are done", page.locator(".step.done").count() == 4)
