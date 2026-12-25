ASK = "(() => { const e = new Event('beforeunload', { cancelable: true }); dispatchEvent(e); return e.defaultPrevented })()"
check("leaving a saved page asks nothing", not page.evaluate(ASK))
page.evaluate("void (Storage.prototype.setItem = () => { throw new Error('full') })")
page.click('#plist .part[data-id="ne555"]')
page.locator("#stage svg").click(position={"x": 250, "y": 170})
page.keyboard.press("Escape")
check("leaving with work that could not be saved asks first", page.evaluate(ASK))
