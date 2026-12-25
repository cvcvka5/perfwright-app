for x in (150, 320):
    page.click('#plist .part[data-id="res-quarter"]')
    page.locator("#stage svg").click(position={"x": x, "y": 170})
page.keyboard.press("Escape")
page.keyboard.press("Control+a")
page.fill("#groupvalue", "4.7k")
page.press("#groupvalue", "Enter")
values = page.evaluate("window.__pw.doc.parts.map(p => p.value)")
check("one box sets the value of all of them", values == ["4.7k", "4.7k"], values)
