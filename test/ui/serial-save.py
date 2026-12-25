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
with page.expect_download() as got:
    page.click('#cin [data-c="keep"]', timeout=5000)
data = open(got.value.path()).read()
check("the file holds what was printed", data.startswith("1") and "3" in data, data[:40])
