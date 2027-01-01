# The code editor starts at the top of the board area, and only the progress strip may stand above it.
page.fill("#gen", "traffic light")
page.press("#gen", "Enter")
page.click('#modes [data-mode="code"]')
page.wait_for_selector("#csrc", state="visible")
gap = "() => document.querySelector('#code').getBoundingClientRect().top - document.querySelector('#stagewrap').getBoundingClientRect().top"
for width in (1500, 1024):
    page.set_viewport_size({"width": width, "height": 900})
    page.evaluate("document.body.classList.add('no-steps')")
    if width > 1100:
        check(f"{width} px: no empty strip above the editor", abs(page.evaluate(gap)) < 1, page.evaluate(gap))
        page.screenshot(path="/tmp/code-gap.png")
        page.evaluate("document.body.classList.remove('no-steps')")
        check(f"{width} px: the strip has its room when shown", abs(page.evaluate(gap) - 38) < 1, page.evaluate(gap))
    else:
        top = "() => document.querySelector('#stage').getBoundingClientRect().top - document.querySelector('#stagewrap').getBoundingClientRect().top"
        check(f"{width} px: the board starts at the top", abs(page.evaluate(top)) < 1, page.evaluate(top))
page.set_viewport_size({"width": 1500, "height": 900})
