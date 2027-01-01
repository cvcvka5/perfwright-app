# a blink request that names a board, and what renaming a net to a name in use does
import json
stored = lambda: json.loads(page.evaluate("localStorage.getItem('perfwright')"))
page.fill("#gen", "blinker with Arduino Nano")
page.press("#gen", "Enter")
page.wait_for_function("localStorage.getItem('perfwright')?.includes('arduino-nano')")
ids = [p["id"] for p in stored()["parts"]]
check("blinking with a named board gives that board and an LED", "led-5mm" in ids and "ne555" not in ids, ids)

page.fill("#gen", "555 blinker 2 Hz")
page.press("#gen", "Enter")
page.wait_for_function("localStorage.getItem('perfwright')?.includes('ne555')")
page.click("text=Nets >> nth=0")
first = page.locator("input.netname:visible").first
first.fill("gnd")
first.press("Enter")
names = [n["name"] for n in stored()["nets"]]
check("a net renamed to gnd joins GND", "GND" in names and "gnd" not in names and "VCC" not in names, names)
check("and it is said", page.get_by_text("VCC and GND are now one net").count() > 0)
