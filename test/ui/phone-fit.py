# What a phone, a tablet and a narrow laptop can reach: nothing lies over another button or off the top of the screen.
FIT = """() => {
  const box = s => { const e = document.querySelector(s); const r = e && e.getBoundingClientRect();
    return r && r.width && r.height ? r : null; };
  const over = (a, b) => a && b && a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
  const seen = s => { const r = box(s); if (!r) return false;
    const hit = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
    return !!hit && document.querySelector(s).contains(hit); };
  return { tools: over(box('#tools'), box('#zoom')), sheet: over(box('#sheettools'), box('#zoom')),
    name: seen('#pname'), close: seen('#code header button:last-child'), zoom: seen('#zoom button') };
}"""


def fit(width, height):
    ctx = page.context.browser.new_context(viewport={'width': width, 'height': height}, has_touch=True, is_mobile=True)
    p = ctx.new_page()
    p.goto(page.url.split('#')[0])
    p.wait_for_selector('#gallery [data-demo]')
    p.locator('#gallery [data-demo="traffic light"]').tap()
    p.wait_for_timeout(500)
    return ctx, p


for width, height in [(320, 640), (390, 844), (844, 390)]:
    ctx, p = fit(width, height)
    seen = p.evaluate(FIT)
    check(f'{width}x{height}: the project name is on screen and the zoom is clear of the tools',
          seen['name'] and not seen['tools'] and seen['zoom'], seen)
    p.locator('#vsch').tap()
    p.wait_for_timeout(400)
    seen = p.evaluate(FIT)
    check(f'{width}x{height}: the zoom is clear of the schematic tools', not seen['sheet'], seen)
    p.locator('#modes [data-mode="simulate"]').tap()
    p.wait_for_timeout(300)
    p.locator('#modes [data-mode="code"]').tap()
    p.wait_for_timeout(800)
    seen = p.evaluate(FIT)
    check(f'{width}x{height}: the editor closes from a button that is on screen', seen['close'], seen)
    ctx.close()

ctx, p = fit(390, 844)
p.locator('#morebtn').tap()
p.locator('#newmore').tap()
p.wait_for_timeout(400)
check('on a phone a new project starts from the More menu', p.evaluate("document.querySelector('#foot').textContent.includes('0 parts')"))
ctx.close()
