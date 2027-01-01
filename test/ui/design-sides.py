# The design window on both sides and turned: clicks land in the hole under the pointer, drags go the way they look
d = page.evaluate
doc = lambda: d("window.__pw.doc")
page.fill("#gen", "555 blinker")
page.click("#genbtn")
page.wait_for_function("window.__pw.doc.parts.length > 3")
d("document.activeElement.blur()")
page.click('#tools button[data-tool="note"]')
svg = page.locator("#stage > svg").first


def hole_size():
    return d("(() => { const s = document.querySelector('#stage > svg'); return s.viewBox.baseVal.width / window.__pw.doc.board.cols })()")


def centre(sel):
    b = page.locator(sel).first.bounding_box()
    return b["x"] + b["width"] / 2, b["y"] + b["height"] / 2


def drag(a, dx, dy):
    page.mouse.move(*a)
    page.mouse.down()
    page.mouse.move(a[0] + dx, a[1] + dy, steps=6)
    page.mouse.up()
    page.wait_for_timeout(80)


# one note in the middle of the board
b = svg.bounding_box()
page.mouse.click(b["x"] + b["width"] * 0.6, b["y"] + b["height"] * 0.6)
page.fill('#noteedit [name="text"]', "here")
page.keyboard.press("Enter")
for side in ("#vtop", "#vbot"):
    page.click(side)
    for turn in range(4):
        before = centre("#stage .note")
        drag(before, 3 * hole_size(), 0)
        after = centre("#stage .note")
        moved = (after[0] - before[0], after[1] - before[1])
        check(f"{side} turned {turn}: a dragged note follows the pointer", moved[0] > 2 * hole_size() and abs(moved[1]) < hole_size(), moved)
        drag(after, -3 * hole_size(), 0)
        page.click("#vspin")
    page.click('#tools button[data-tool="note"]')

# zooming to a part finds it on a turned board
page.click("#vtop")
page.click('#tools button[data-tool="select"]')
page.click("#vspin")
ref = doc()["parts"][-1]["ref"]
page.click(f'#stage [data-ref="{ref}"] .hit', force=True)
page.keyboard.press("Control+k")
page.keyboard.type("zoom to")
page.keyboard.press("Enter")
page.wait_for_timeout(200)
part, stage = page.locator(f'#stage [data-ref="{ref}"]').first.bounding_box(), page.locator("#stage").bounding_box()
off = (part["x"] + part["width"] / 2 - stage["x"] - stage["width"] / 2, part["y"] + part["height"] / 2 - stage["y"] - stage["height"] / 2)
check("zoom to a part brings it into view on a turned board", abs(off[0]) < stage["width"] / 2 and abs(off[1]) < stage["height"] / 2, off)

# the zoom buttons keep the middle in the middle
page.click('[data-z="0"]')
for _ in range(3):
    page.click('[data-z="+"]')
d("(() => { const s = document.querySelector('#stage'); s.scrollLeft = (s.scrollWidth - s.clientWidth) / 2; s.scrollTop = (s.scrollHeight - s.clientHeight) / 2 })()")
middle = "(() => { const s = document.querySelector('#stage'), v = s.firstElementChild.getBoundingClientRect(), r = s.getBoundingClientRect(); return [(r.x + r.width / 2 - v.x) / v.width, (r.y + r.height / 2 - v.y) / v.height] })()"
was = d(middle)
page.click('[data-z="+"]')
page.click('[data-z="+"]')
now = d(middle)
check("a zoom button keeps the middle of the view", abs(now[0] - was[0]) < 0.03 and abs(now[1] - was[1]) < 0.03, (was, now))

# a pad of a part off the board can be dragged from either side, also with copper under it
page.click('[data-z="0"]')
r = page.locator('#stage [data-ref="D1"] .hit').first.bounding_box()
page.mouse.click(r["x"] + r["width"] / 2, r["y"] + r["height"] / 2, button="right")
page.click('#ctx button:has-text("Wire off board")')
for side in ("#vtop", "#vbot"):
    page.click(side)
    leads = lambda: next(p["leads"] for p in doc()["parts"] if p["ref"] == "D1")
    was = leads()
    drag(centre('#stage [data-pad="D1.1"]'), 0, 3 * hole_size())
    check(f"{side}: the pad of a flying lead can be dragged", leads() != was, was)
    page.keyboard.press("Control+z")
