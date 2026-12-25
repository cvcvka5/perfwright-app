# a part without a model says so on the board, and a GPS module sends a fix to a listening board
import json

sketch = "void setup() { Serial.begin(9600); }\nvoid loop() { if (Serial.available()) Serial.write(Serial.read()); }"
board = {"cols": 50, "rows": 30}
parts = [
    {"ref": "M1", "id": "arduino-nano", "x": 3, "y": 4, "rot": 0},
    {"ref": "U1", "id": "neo6m", "x": 20, "y": 8, "rot": 0},
    {"ref": "U2", "id": "hc-05", "x": 32, "y": 12, "rot": 0},
]
nets = [{"name": "GPS", "pins": ["U1.3", "M1.2"]}]
file = json.dumps({"board": board, "parts": parts, "nets": nets, "programs": {"M1": sketch}})
page.evaluate("document.querySelector('#gallery').hidden = true")
page.set_input_files("#file", files=[{"name": "g.json", "mimeType": "application/json", "buffer": file.encode()}])
page.wait_for_timeout(500)
page.click('#modes [data-mode="simulate"]')
page.wait_for_function("document.querySelector('#stage').textContent.includes('not simulated')", timeout=10000)
check("a part without a model is marked on the board", True)
page.click('[data-code="edit"]')
page.wait_for_function("document.querySelector('#cserial').textContent.includes('GPGGA')", timeout=20000)
check("the GPS stand-in reaches the board", True)
