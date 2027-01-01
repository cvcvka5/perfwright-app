# the board stands in the middle, and nothing in the bars is cut off or lies over something else
def sized(w, h, before=""):
    one = page.context.browser.new_context(viewport={"width": w, "height": h})
    one.add_init_script("window.__seenTour = true;" + before)
    p = one.new_page()
    p.goto(page.url.split("#")[0])
    p.wait_for_selector("#stage svg")
    p.evaluate("localStorage.removeItem('perfwright-projects')")
    return one, p

one, p = sized(1440, 900)
gap = p.evaluate("""(() => { const s = document.querySelector('#stage').getBoundingClientRect(),
    b = document.querySelector('#stage > svg').getBoundingClientRect();
    return [b.left - s.left - (s.right - b.right), b.top - s.top - (s.bottom - b.bottom)]; })()""")
check("the board is centred", all(abs(v) <= 2 for v in gap), gap)
p.evaluate("document.querySelector('#gen').value = 'traffic light'; document.querySelector('#genbtn').click()")
p.wait_for_function("document.body.textContent.includes('Placed and routed')")
check("one jumper is not several", "1 jumpers" not in p.inner_text("body"))
one.close()

for w, h in ((844, 390), (1101, 700)):
    one, p = sized(w, h)
    p.click("#vsch")
    cut = p.evaluate("(e => e.scrollWidth - e.clientWidth)(document.querySelector('#sheettools'))")
    check(f"the schematic tools fit at {w}", cut <= 0, cut)
    one.close()

one, p = sized(1100, 700, "localStorage.setItem('perfwright-look', JSON.stringify({ text: 'larger' }));")
cut = p.evaluate("(e => e.scrollWidth - e.clientWidth)(document.querySelector('#chips'))")
check("larger text keeps the part groups whole", cut <= 0, cut)
one.close()

for w in (360, 390):
    one, p = sized(w, 700)
    over = p.evaluate("""(() => { const a = document.querySelector('.hrow.tools .more-across'),
        r = document.querySelector('#route').getBoundingClientRect();
        return a && !a.hidden ? r.right - a.getBoundingClientRect().left : 0; })()""")
    check(f"the toolbar arrow stays clear of Route at {w}", over <= 0, over)
    one.close()
