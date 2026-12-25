page.locator("#stage svg").click(button="right", position={"x": 60, "y": 60})
IN = "[...document.querySelectorAll('#ctx button')].indexOf(document.activeElement)"
n = page.evaluate("document.querySelectorAll('#ctx button').length")
page.keyboard.press("End")
check("End goes to the last entry of the menu", page.evaluate(IN) == n - 1)
page.keyboard.press("Home")
check("Home goes to the first", page.evaluate(IN) == 0)
