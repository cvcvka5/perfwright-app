page.click("#pname")
page.keyboard.type("Blinker")
check("typing in the name box replaces the old name", page.input_value("#pname") == "Blinker", page.input_value("#pname"))
page.keyboard.press("Enter")
