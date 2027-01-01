# Arrow keys on a turned board, a trace drawn twice, and parts left off a smaller board
def hole(x, y):
    return page.evaluate(
        """([x, y]) => { const s = document.querySelector('#stage svg'), cell = s.viewBox.baseVal.width / window.__pw.doc.board.cols;
        const p = new DOMPoint((x + 0.5) * cell, (y + 0.5) * cell).matrixTransform(s.getScreenCTM()); return [p.x, p.y]; }""",
        [x, y],
    )


def middle(ref):
    box = page.locator(f'#stage [data-ref="{ref}"]').first.bounding_box()
    return (box["x"] + box["width"] / 2, box["y"] + box["height"] / 2)


page.locator("#plist button", has_text="Resistor 1/4 W").first.click()
page.keyboard.down("Shift")
page.mouse.click(*hole(8, 6))
page.mouse.click(*hole(8, 10))
page.keyboard.up("Shift")
page.keyboard.press("Escape")
page.click("#vspin")
page.evaluate("document.activeElement.blur()")
page.keyboard.press("Control+a")
before = middle("R1")
page.keyboard.press("ArrowRight")
after = middle("R1")
moved = (after[0] - before[0], after[1] - before[1])
check("two picked parts go right on a turned board", moved[0] > 5 and abs(moved[1]) < 2, moved)
for _ in range(3):
    page.click("#vspin")
page.evaluate("document.activeElement.blur()")

page.keyboard.press("Escape")
page.click('[data-tool="trace"]')
for x in (3, 8, 3, 8):
    page.mouse.click(*hole(x, 16))
page.keyboard.press("Escape")
drawn = page.evaluate("window.__pw.doc.routes.traces.length")
check("the same trace drawn again is still one trace", drawn == 1, drawn)

page.fill("#cols", "6")
page.press("#cols", "Enter")
said = page.locator("#toast").inner_text()
check("a smaller board says which parts fell off", "off the board" in said and "R1" in said, said)
