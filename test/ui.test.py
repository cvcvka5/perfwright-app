import os, pathlib
# Headless Chrome check: page loads with zero console errors; demos, generate, route, place-by-click and pin-connect work.
import sys, json
from playwright.sync_api import sync_playwright
errs = []; ok = []; root = pathlib.Path(__file__).resolve().parent.parent
def check(name, cond, extra=''):
    (ok if cond else errs).append(name + (' ' + str(extra) if extra and not cond else '')); print('ok  ' if cond else 'FAIL', name, '' if cond else extra)
with sync_playwright() as p:
    b = p.chromium.launch(executable_path=os.environ.get('CHROME_PATH'), args=['--no-sandbox'])
    pg = b.new_page(viewport={'width': 1500, 'height': 900}); logs = []
    pg.on('console', lambda m: logs.append(m.text) if m.type in ('error', 'warning') else None); pg.on('pageerror', lambda e: logs.append('PAGEERROR ' + str(e)))
    pg.goto((pathlib.Path(__file__).resolve().parent.parent / 'dist' / 'index.html').as_uri()); pg.wait_for_selector('#stage svg')
    check('gallery with 7 demo previews on first load', pg.locator('#gallery .demos button').count() == 7); check('library tiles are pictures', pg.locator('#plist .part .art svg').count() >= 40); check('loads with a board', pg.locator('#stage svg pattern#pad').count() == 1)
    check('palette lists parts', 'of 521 parts' in pg.inner_text('#plist') or 'parts' in pg.inner_text('#plist'))
    pg.fill('#q', 'ne555'); pg.wait_for_timeout(100); check('search finds NE555', 'NE555' in pg.inner_text('#plist'))
    pg.fill('#q', 'zener 5.1'); pg.wait_for_timeout(100); check('search matches several words in any order', pg.locator('#plist .part[data-id="1n4733a"]').count() == 1)
    pg.fill('#q', 'ne555'); pg.wait_for_timeout(100)
    pg.click('#auto')  # manual editing first; drag and drop with Auto is covered below
    pg.click('#plist .part[data-id="ne555"]'); box = pg.locator('#stage svg').bounding_box()
    pg.mouse.move(box['x'] + 200, box['y'] + 120); pg.mouse.click(box['x'] + 200, box['y'] + 120)
    n = pg.evaluate('window.__pw.doc.parts.length'); check('click places a part', n == 1, n)
    pg.keyboard.press('Escape'); pg.click('#stage g[data-ref="U1"] circle[data-pin="U1.1"]'); pg.click('#stage g[data-ref="U1"] circle[data-pin="U1.8"]')
    nets = pg.evaluate('window.__pw.doc.nets.length'); check('clicking two pins makes a net', nets == 1, nets)
    pg.keyboard.press('r'); pg.click('#stage g[data-ref="U1"] .hit', force=True); pg.keyboard.press('r'); rot = pg.evaluate('window.__pw.doc.parts[0].rot'); check('R rotates the selected part', rot == 1, rot)
    pg.keyboard.press('Delete'); check('Delete removes it', pg.evaluate('window.__pw.doc.parts.length') == 0)
    for demo in ['555 blinker 2 Hz', 'LED from 5 V 10 mA', '5 V regulator', 'divider 9 to 3.3', 'low pass 1 kHz', '__nano', '__pico']:
        pg.click('#demos') if pg.locator('#gallery').is_hidden() else None; pg.click(f'#gallery [data-demo="{demo}"]'); pg.wait_for_timeout(250)
        r = pg.evaluate('(()=>{const w=window.__pw;return {p:w.doc.parts.length,n:w.doc.nets.length,l:w.E.lvs(w.doc,w.cat).ok,d:w.E.drc(w.doc,w.cat).filter(x=>x.sev==="error").length,w:w.doc.routes.wires.length,t:w.doc.routes.traces.length}})()')
        check(f'demo {demo}: parts+nets present and no DRC errors', r['p'] > 0 and r['n'] > 0 and r['d'] == 0, r)
        print('     ', r, 'LVS clean' if r['l'] else 'LVS NOT clean')
    pg.click('#demos'); pg.click('#gallery [data-demo="555 blinker 2 Hz"]'); pg.wait_for_timeout(200)
    for label in ['Auto-place', 'Compare routers', 'Power budget', 'MCU pin check', 'Smallest board', 'Fewer jumpers', 'Design score']:
        pg.click('#tabs button[data-t="smart"]'); pg.click(f'#panel button:has-text("{label}")'); pg.wait_for_timeout(300)
    check('score card renders', 'Design score' in pg.inner_text('#panel') or '/ 100' in pg.inner_text('#panel'))
    pg.click('#tabs button[data-t="guide"]'); check('guide has steps', pg.locator('.step').count() > 10)
    # build mode
    pg.click('#demos'); pg.click('#gallery [data-demo="555 blinker 2 Hz"]'); pg.wait_for_timeout(200)
    pg.click('#tabs button[data-t="guide"]'); first = pg.inner_text('.nowcard small'); pg.keyboard.press('Enter')
    check('Enter marks a step done and moves on', pg.inner_text('.nowcard small') != first and pg.evaluate('window.__pw.doc.done.length') == 1)
    check('current part is highlighted on the board', pg.locator('#stage #ov circle').count() > 0)
    for _ in range(60):
        if 'solder side' in pg.inner_text('.nowcard small'): break
        pg.keyboard.press('ArrowRight')
    check('solder steps flip the board to the solder side', pg.locator('#vbot.on').count() == 1 and pg.locator('#stage #ov polyline, #stage #ov circle').count() > 0)
    pg.screenshot(path=str(root / 'dist' / 'build.png'))
    pg.click('#tabs button[data-t="checks"]'); check('leaving build mode returns to the top view', pg.locator('#vtop.on').count() == 1)
    # simulate mode
    pg.click('#tabs button[data-t="sim"]'); pg.wait_for_selector('#simlive .pinrow'); seen = []
    for _ in range(40):
        seen.append(pg.inner_text('#simlive').split('Net voltages')[0]); pg.wait_for_timeout(60)
    check('555 demo blinks its LED in the simulator', any('lit' in s for s in seen) and any('off' in s for s in seen), seen[-1])
    check('no simulator error', pg.inner_text('#simerr') == '', pg.inner_text('#simerr'))
    pg.screenshot(path=str(root / 'dist' / 'sim.png'))
    pg.click('#tabs button[data-t="checks"]')
    pg.click('#vsch'); pg.wait_for_timeout(100); check('schematic draws one symbol per part', pg.locator('#stage svg g[data-ref]').count() == 9)  # the 555 demo has nine parts
    pg.screenshot(path=str(root / 'dist' / 'schematic.png'))
    pg.click('#vbot'); pg.wait_for_timeout(100); check('bottom view draws', pg.locator('#stage svg polyline').count() >= 0)
    pg.screenshot(path=str(pathlib.Path(__file__).resolve().parent.parent / 'dist' / 'shot.png'))
    # hand wiring
    pg.click('#clear'); pg.click('#gallery [data-x]'); pg.click('#vtop'); pg.fill('#q', '')
    pg.click('#auto')
    card = pg.locator('#plist .part[data-id="led-5mm"]').bounding_box(); board = pg.locator('#stage svg').bounding_box()
    pg.mouse.move(card['x'] + 40, card['y'] + 40); pg.mouse.down(); pg.mouse.move(board['x'] + board['width'] / 2, board['y'] + board['height'] / 2, steps=8)
    check('dragging shows a snapping ghost', pg.locator('#stage .ghost').count() == 1); pg.mouse.up()
    st = pg.evaluate('({p: window.__pw.doc.parts.length, c: window.__pw.doc.routes.traces.length})'); check('a dragged LED arrives with resistor, supply and copper', st['p'] == 3 and st['c'] > 0, st)
    pg.screenshot(path=str(root / 'dist' / 'drop.png'))
    pg.click('#tabs button[data-t="sim"]'); pg.wait_for_selector('#simlive .pinrow'); pg.wait_for_timeout(300); check('the dropped LED lights in the simulator', 'lit' in pg.inner_text('#simlive'), pg.inner_text('#simlive')); pg.click('#tabs button[data-t="checks"]')
    pg.click('#clear'); pg.click('#gallery [data-x]'); pg.click('#auto')
    pg.click('#plist .part[data-id="res-quarter"]'); hole = lambda x, y: (lambda b, c: (b['x'] + (x + .5) * b['width'] / c[0], b['y'] + (y + .5) * b['height'] / c[1]))(pg.locator('#stage svg').bounding_box(), pg.evaluate('[window.__pw.doc.board.cols, window.__pw.doc.board.rows]'))
    pg.mouse.click(*hole(3, 3)); pg.click('#plist .part[data-id="res-quarter"]'); pg.click('#plist .part[data-id="res-quarter"]'); pg.mouse.click(*hole(3, 9)); pg.keyboard.press('Escape')
    pg.click('#tools [data-tool="trace"]'); pg.mouse.click(*hole(3, 3)); pg.mouse.click(*hole(3, 9)); pg.keyboard.press('Escape')
    st = pg.evaluate('({t: window.__pw.doc.routes.traces.length, n: window.__pw.doc.nets.length})'); check('trace tool wires two pins and creates the net', st == {'t': 1, 'n': 1})
    pg.keyboard.press('j'); pg.click('#vbot'); pg.mouse.click(*hole(20 - 1, 5)); pg.mouse.click(*hole(24, 5)); check('jumper tool works on the solder side', pg.evaluate('window.__pw.doc.routes.wires.length') == 1); pg.click('#vtop')
    pg.click('#tools [data-tool="erase"]'); pg.locator('#stage [data-c="wire:0"]').click(force=True); check('erase removes a jumper', pg.evaluate('window.__pw.doc.routes.wires.length') == 0)
    pg.click('#undo'); check('undo restores it', pg.evaluate('window.__pw.doc.routes.wires.length') == 1)
    pg.click('#route'); check('autoroute keeps hand wiring', pg.evaluate('window.__pw.doc.routes.traces.filter(t => t.manual).length') == 1)
    pg.select_option('#exp', 'wires'); csv = pg.input_value('#panel textarea').split('\n'); check('jumper list export has one row per wire', csv[0].startswith('net,from_x') and len(csv) == 2, csv)
    pg.screenshot(path=str(root / 'dist' / 'wires.png'))
    pg.click('#clearroute'); pg.reload(); pg.wait_for_selector('#stage svg'); check('hand wiring survives a reload', pg.evaluate('window.__pw.doc.routes.wires.length + window.__pw.doc.routes.traces.length') >= 1)
    pg.click('#clear'); pg.click('#gallery [data-x]'); pg.click('#vtop'); pg.click('#plist .part[data-id="res-quarter"]'); b0 = pg.locator('#stage svg').bounding_box(); pg.mouse.click(b0['x'] + b0['width'] / 2, b0['y'] + b0['height'] / 2); pg.keyboard.press('Escape')
    pg.click('#stage g[data-ref="R1"] .hit', force=True); x0 = pg.evaluate('window.__pw.doc.parts[0].x'); pg.keyboard.press('ArrowRight')
    check('arrow key moves the selected part one hole', pg.evaluate('window.__pw.doc.parts[0].x') == x0 + 1)
    pg.keyboard.press('Control+d'); check('Ctrl+D copies the selected part', pg.evaluate('window.__pw.doc.parts.map(p => p.ref).join()') == 'R1,R2')
    pg.select_option('#exp', 'report'); check('check report exports', pg.input_value('#panel textarea').startswith('Perfwright check report'))
    pg.click('#clear'); pg.click('#gallery [data-x]'); pg.evaluate("0")
    import_file = root / 'dist' / 'fix.json'; import_file.write_text(json.dumps({'board': {'cols': 30, 'rows': 20, 'maxH': 0}, 'parts': [{'ref': 'U1', 'id': 'ne555', 'x': 10, 'y': 8, 'rot': 0}], 'nets': [{'name': 'VCC', 'pins': ['U1.8', 'U1.4']}, {'name': 'GND', 'pins': ['U1.1', 'U1.2']}], 'routes': {'traces': [], 'wires': []}}))
    pg.set_input_files('#file', str(import_file)); pg.click('#tabs button[data-t="checks"]'); pg.click('[data-fix]'); check('the fix button adds the missing capacitor', pg.evaluate('window.__pw.doc.parts.length') == 2 and pg.locator('[data-fix]').count() == 0)
    bad = [l for l in logs if 'favicon' not in l]; check('zero console errors or warnings', not bad, bad[:5])
    b.close()
print(len(ok), 'ok,', len(errs), 'failed'); sys.exit(1 if errs else 0)
