# a servo shows its arm on the board while the program runs
page.click("#demos") if not page.locator("#gallery [data-demo]").first.is_visible() else None
page.click('#gallery [data-demo="servo with Pico"]')
page.wait_for_timeout(300)
page.click('#modes [data-mode="simulate"]')
page.wait_for_selector("#stage .live-part", timeout=8000)
first = page.inner_html("#stage .live-part")
# the arm sweeps back and forth, so a single later sample can land where it started
moved = False
for _ in range(40):
    page.wait_for_timeout(130)
    moved = moved or page.inner_html("#stage .live-part") != first
check("the servo arm is drawn and moves", moved)
