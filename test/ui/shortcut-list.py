page.keyboard.press("?")
text = page.locator("#keylist").inner_text()
check("the list has the newer shortcuts", "Ctrl Shift Z" in text and "Ctrl V" in text and "Page Up" in text)
