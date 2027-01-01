# controls that ran into or off each other on narrow screens, in the schematic and with larger text
phone = page.context.browser.new_context(viewport={'width': 360, 'height': 640}, has_touch=True, is_mobile=True)
p = phone.new_page()
p.add_init_script("window.__seenTour = true; localStorage.setItem('perfwright-look', JSON.stringify({text: 'larger'}))")
p.goto(page.url.split('#')[0])
p.wait_for_selector('#stage svg')
p.evaluate("document.querySelector('#projbtn').click()")
p.wait_for_selector('#projects[open]')
check('the project list fits a narrow phone', p.evaluate("""() => {
  const d = document.querySelector('#projects'), r = d.getBoundingClientRect();
  return [...d.querySelectorAll('button, small')].every(e => e.getBoundingClientRect().right <= r.right + 1);
}"""))
p.keyboard.press('Escape')
p.keyboard.press('Control+,')
p.wait_for_selector('#preflist .pref')
check('a setting keeps room for its name', p.evaluate(
    "[...document.querySelectorAll('#preflist .pref b')].every(e => !e.clientWidth || e.scrollWidth <= e.clientWidth + 2)"))
phone.close()

wide = page.context.browser.new_context(viewport={'width': 820, 'height': 1180}, has_touch=True)
p = wide.new_page()
p.add_init_script("window.__seenTour = true; localStorage.setItem('perfwright-look', JSON.stringify({text: 'larger'}))")
p.goto(page.url.split('#')[0])
p.wait_for_selector('#stage svg')
p.evaluate("document.querySelector('#vsch').click()")
p.wait_for_selector('#sheettools:not([hidden])')
check('the zoom buttons clear the schematic tools', p.evaluate("""() => {
  const a = document.querySelector('#zoom').getBoundingClientRect(), b = document.querySelector('#sheettools').getBoundingClientRect();
  return a.bottom <= b.top + 1 || a.left >= b.right - 1;
}"""))
wide.close()
