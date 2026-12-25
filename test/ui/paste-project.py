import json

text = json.dumps({"v": 1, "board": {"cols": 30, "rows": 20}, "parts": [{"ref": "R1", "id": "res-quarter", "x": 4, "y": 4}], "nets": [], "routes": {"traces": [], "wires": []}})
page.evaluate("t => navigator.clipboard.writeText(t)", text)
page.keyboard.press("Control+v")
page.wait_for_function("window.__pw.doc.parts.length === 1")
check("a copied project can be pasted onto the page", page.evaluate("window.__pw.doc.parts[0].ref") == "R1")
