if page.locator("#gallery").is_visible():
    page.click("#gallery [data-x]")
page.fill("#gen", "traffic light")
page.press("#gen", "Enter")
page.click('#modes [data-mode="simulate"]')
page.click('[data-code="edit"]')
page.wait_for_function("document.querySelector('#cstate').textContent.startsWith('Running')", timeout=30000)
page.fill("#csrc", "int n = 0;\nvoid setup() {\n  Serial.begin(9600);\n}\nvoid loop() {\n  n++;\n  Serial.println(n);\n  delay(100);\n}\n")
page.press("#csrc", "Control+Enter")
page.wait_for_function("document.querySelector('#cserial').textContent.includes('3')", timeout=30000)
for word in ("on", "off"):
    page.fill("#csend", word)
    page.press("#csend", "Enter")
seen = []
for key in ("ArrowUp", "ArrowUp", "ArrowDown", "ArrowDown"):
    page.press("#csend", key)
    seen.append(page.input_value("#csend"))
check("the arrows walk the sent lines", seen == ["off", "on", "off", ""], seen)
