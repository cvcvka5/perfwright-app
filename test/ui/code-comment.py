# Ctrl+/ and indenting read whole lines, wherever the caret is, and leave alone a line that is only touched
page.fill("#gen", "traffic light")
page.press("#gen", "Enter")
page.click('#modes [data-mode="code"]')
if page.locator('[data-code="edit"]').count():
    page.click('[data-code="edit"]')


def after(text, start, end, key):
    page.fill("#csrc", text)
    page.focus("#csrc")
    page.evaluate("([a, b]) => document.querySelector('#csrc').setSelectionRange(a, b)", [start, end])
    page.keyboard.press(key)
    return page.input_value("#csrc")


got = after("int a;\n", 0, 0, "Control+/")
check("Ctrl+/ comments the line with the caret at its start", got == "// int a;\n", repr(got))
got = after("// int a;\n", 0, 0, "Control+/")
check("Ctrl+/ brings it back", got == "int a;\n", repr(got))
got = after("a;\nb;\n", 0, 3, "Tab")
check("indenting leaves the line the selection only reaches", got == "  a;\nb;\n", repr(got))
