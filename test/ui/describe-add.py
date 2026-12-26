# describing parts adds them to the design that is open
more(page, "#demos") if not page.locator("#gallery [data-demo]").first.is_visible() else None
page.click('#gallery [data-demo="servo with Pico"]')
page.wait_for_timeout(300)
had = page.evaluate("window.__pw.doc.parts.length")
page.fill("#gen", "add a buzzer and a button")
page.press("#gen", "Enter")
page.wait_for_timeout(1500)
ids = page.evaluate("window.__pw.doc.parts.map(p => p.id)")
check("the parts join the open design", len(ids) >= had + 2 and "servo-sg90" in ids and "buzzer-active" in ids, ids)
page.keyboard.press("Escape")
page.click("#undo")
page.wait_for_timeout(300)
check("one undo takes them back", page.evaluate("window.__pw.doc.parts.length") == had)
