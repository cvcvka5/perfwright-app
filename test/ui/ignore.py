# a warning can be ignored from its right-click menu, and brought back
import json

# a module hanging over the edge is worth a warning
board = {"cols": 30, "rows": 20}
parts = [{"ref": "M1", "id": "arduino-nano", "x": 4, "y": 0, "rot": 0}]
page.set_input_files(
    "#file",
    files=[{"name": "w.json", "mimeType": "application/json", "buffer": json.dumps({"board": board, "parts": parts, "nets": []}).encode()}],
)
page.wait_for_timeout(400)
page.click('#tabs button[data-t="checks"]')
rows = page.locator("#panel [data-finding]")
had = rows.count()
check("there is a warning to ignore", had > 0, page.inner_text("#panel")[:200])
rows.first.click(button="right")
page.wait_for_timeout(200)
page.locator("#ctx").get_by_text("Ignore this one").click()
page.wait_for_timeout(200)
check("the ignored warning leaves the list", page.locator("#panel [data-finding]").count() == had - 1)
check("and is kept with the project", page.evaluate("window.__pw.doc.ignored.length") == 1)
page.click("#panel [data-restore]")
page.wait_for_timeout(200)
check("restore brings it back", page.locator("#panel [data-finding]").count() == had)
# an error asks first: saying no keeps it
page.set_input_files(
    "#file",
    files=[{"name": "e.json", "mimeType": "application/json", "buffer": json.dumps({"board": board, "parts": [parts[0], dict(parts[0], ref="M2")], "nets": []}).encode()}],
)
page.wait_for_timeout(400)
page.click('#tabs button[data-t="checks"]')
page.once("dialog", lambda d: d.dismiss())
page.locator("#panel .item.error[data-finding]").first.click(button="right")
page.locator("#ctx").get_by_text("Ignore this one").click()
page.wait_for_timeout(200)
check("an error is not ignored without a yes", page.evaluate("!window.__pw.doc.ignored"))
