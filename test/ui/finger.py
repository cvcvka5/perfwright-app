# a wire that was tapped can be dragged with a finger, on the board and in the schematic
phone = page.context.browser.new_context(viewport={"width": 390, "height": 844}, has_touch=True, is_mobile=True)
tp = phone.new_page()
said = []
tp.on("pageerror", lambda e: said.append(str(e)))
tp.goto((root / "dist" / "index.html").as_uri())
tp.locator('#gallery [data-demo="555 blinker 2 Hz"]').tap()
tp.wait_for_timeout(300)
cdp = phone.new_cdp_session(page)
MIDDLE = """sel => {
  for (const el of document.querySelectorAll(sel)) {
    const l = el.tagName === 'polyline' ? el : el.querySelector('polyline');
    for (let i = 1; i < l.points.numberOfItems; i++) {
      const a = l.points.getItem(i - 1), z = l.points.getItem(i), m = l.ownerSVGElement.createSVGPoint();
      if (Math.hypot(a.x - z.x, a.y - z.y) < 30) continue;
      m.x = (a.x + z.x) / 2;
      m.y = (a.y + z.y) / 2;
      const q = m.matrixTransform(l.getScreenCTM()), hit = document.elementFromPoint(q.x, q.y);
      if (hit && (hit === l || el.contains(hit))) return [q.x, q.y, Math.abs(a.x - z.x) > Math.abs(a.y - z.y)];
    }
  }
}"""
drawn = lambda: tp.evaluate("JSON.stringify([window.__pw.doc.routes, window.__pw.doc.sheet || 0])")


def finger_drag(sel):
    x, y, flat = tp.evaluate(MIDDLE, sel)
    before = drawn()
    tp.touchscreen.tap(x, y)
    tp.wait_for_timeout(200)
    x, y, flat = tp.evaluate(MIDDLE, sel)
    at = lambda k: [{"x": x + (0 if flat else 30) * k, "y": y + (30 if flat else 0) * k}]
    cdp.send("Input.dispatchTouchEvent", {"type": "touchStart", "touchPoints": at(0)})
    for i in range(1, 7):
        cdp.send("Input.dispatchTouchEvent", {"type": "touchMove", "touchPoints": at(i / 6)})
    cdp.send("Input.dispatchTouchEvent", {"type": "touchEnd", "touchPoints": []})
    tp.wait_for_timeout(200)
    return drawn() != before


check("a finger drags a wire on the board", finger_drag('#stage [data-c^="wire:"], #stage [data-c^="trace:"]'))
tp.locator("#vsch").tap()
tp.wait_for_timeout(300)
check("a finger drags a wire in the schematic", finger_drag('#stage [data-wire="0"]'))
check("dragging by finger raises no errors", not said, said[:3])
phone.close()
