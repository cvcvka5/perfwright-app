# docs/design-system.md, the rules that only a drawn page can show
if not page.locator("#gallery").is_visible():
    page.click("#demos")
page.click("#gallery [data-demo]")
CONTROLS = """() => { const seen = e => e.offsetParent && e.getBoundingClientRect().width > 0;
  const nameless = [...document.querySelectorAll('button,input,select,textarea,[role=button]')].filter(seen)
    .filter(e => e.type !== 'file' && !(e.innerText || '').trim() && !e.getAttribute('aria-label') && !e.title && !e.labels?.length && !e.placeholder)
    .map(e => e.outerHTML.slice(0, 80));
  const cut = [...document.querySelectorAll('button,h2,h3,h4,label,.count,footer span')].filter(seen)
    .filter(e => e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).textOverflow !== 'ellipsis').map(e => e.textContent.trim().slice(0, 40));
  return [...nameless, ...cut]; }"""
size = page.viewport_size
for width, height in [(1440, 900), (1280, 720), (390, 844)]:
    page.set_viewport_size({"width": width, "height": height})
    tabs = page.locator(".tabs button")
    for i in range(tabs.count()):
        if tabs.nth(i).is_visible():
            tabs.nth(i).click()
            bad = page.evaluate(CONTROLS)
            check(f"{width} px, panel {i}: every control has a name and no label is cut off", not bad, bad)
page.set_viewport_size(size)
page.locator(".tabs button", has_text="Nets").click()
right = page.eval_on_selector_all("#panel [data-unnet]", "els => [...new Set(els.map(e => Math.round(e.getBoundingClientRect().right)))]")
check("the delete buttons of the nets line up", len(right) == 1, right)
