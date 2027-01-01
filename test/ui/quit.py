# The desktop app asks before it closes with unsaved code. The shell is stood in for here.
ctx = page.context.browser.new_context(viewport={"width": 1440, "height": 900})
desk = ctx.new_page()
desk.add_init_script(
    "window.quits = 0; window.__TAURI__ = {core: {invoke: c => (c === 'quit_app' && window.quits++, Promise.resolve(c === 'take_opened' ? [] : null))}}"
)
desk.goto(page.url.split("#")[0])
desk.wait_for_function("window.perfClose && window.__pw")
if desk.is_visible("#tour"):
    desk.keyboard.press("Escape")
desk.fill("#gen", "traffic light")
desk.press("#gen", "Enter")
close = lambda: desk.evaluate("window.perfClose()")
quits = lambda: desk.evaluate("window.quits")
close()
check("nothing unsaved: the app just closes", quits() == 1 and not desk.is_visible("#quitdlg"))


def edit(text):
    desk.click('#modes [data-mode="code"]')
    desk.click("#csrc")
    desk.keyboard.press("Control+End")
    desk.keyboard.type(text)
    desk.wait_for_timeout(200)


edit("\n// kept")
close()
check("unsaved code: it asks first", desk.is_visible("#quitdlg") and quits() == 1, desk.inner_text("#quitdlg") if desk.is_visible("#quitdlg") else "")
close()
desk.keyboard.press("Escape")
desk.wait_for_timeout(200)
check("Escape keeps the app and the draft", quits() == 1 and desk.locator("#cfiles .unsaved").count() == 1)
close()
desk.click('#quitdlg [value="save"]')
desk.wait_for_function("window.quits === 2")
check("Save keeps the code and closes", "// kept" in desk.evaluate("JSON.stringify(window.__pw.doc)") and desk.locator("#cfiles .unsaved").count() == 0)
edit("\n// dropped")
close()
desk.click('#quitdlg [value="discard"]')
desk.wait_for_function("window.quits === 3")
check("Don't save closes without it", "// dropped" not in desk.evaluate("JSON.stringify(window.__pw.doc) + localStorage.getItem('perfwright-drafts')"))
ctx.close()
