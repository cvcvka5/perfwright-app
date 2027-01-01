# a file that cannot be opened says so over the board, by its whole name, also where the panel is shut
page.set_viewport_size({"width": 390, "height": 740})
page.set_input_files("#file", files=[{"name": "broken.json", "mimeType": "application/json", "buffer": b"{bad"}])
page.wait_for_selector("#toast:not([hidden])")
said_ = page.inner_text("#toast")
check("a broken file is named over the board", "Could not open broken.json" in said_, said_)
