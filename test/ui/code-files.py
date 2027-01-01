# A program can have more than one file: add, use it from the main one, rename and delete it.
page.fill("#gen", "HC-SR04 with Arduino")
page.press("#gen", "Enter")
page.click('#modes [data-mode="code"]')
page.wait_for_selector("#cfiles")


def add(name):
    page.click("#cfiles [data-fileact=new]")
    page.fill("#cfiles input", name)
    page.press("#cfiles input", "Enter")


add("empty.cpp")
check(
    "a new empty file does not show the text of the file before",
    page.input_value("#csrc") == "" and page.inner_text("#chl").strip() == "",
    page.inner_text("#chl"),
)
page.click("#cfiles [data-fileact=delete]")
page.click("#cfiles [data-fileact=delete]")

check(
    "a header can be picked in the open-file dialog",
    {".h", ".hpp", ".c"} <= set(page.get_attribute("#inofile", "accept").split(",")),
)
add("kept.h")
check("a new file takes the keyboard", page.evaluate("document.activeElement.id") == "csrc")
page.focus('#cfiles [data-file=""]')
page.keyboard.press("Enter")
check(
    "switching files by keyboard keeps the focus on the tab",
    page.evaluate("document.activeElement.dataset.file") == "",
)
page.click('#cfiles [data-file="kept.h"]')
page.click("#cfiles [data-fileact=delete]")
page.click("#csrc")
check("a click elsewhere takes back an armed delete", page.inner_text("#cfiles [data-fileact=delete]") == "Delete")
page.click("#cfiles [data-fileact=new]")
page.click("#csrc")
check("and closes a name box nothing was typed into", not page.query_selector("#cfiles input"))
page.click("#cfiles [data-fileact=new]")
page.fill("#cfiles input", "half")
page.click("#csrc")
check("but keeps a name being typed", page.input_value("#cfiles input") == "half")
page.press("#cfiles input", "Escape")
for i in range(9):
    add(f"a_rather_long_header_{i}.h")


def inside(selector):
    return page.evaluate(
        """s => { const b = document.querySelector('#cfiles').getBoundingClientRect(),
        e = document.querySelector(s).getBoundingClientRect(); return e.left >= b.left - 1 && e.right <= b.right + 1; }""",
        selector,
    )


for part in ["#cfiles .on", "#cfiles [data-fileact=new]", "#cfiles [data-fileact=delete]"]:
    check(f"with many files {part} stays in sight", inside(part))
page.screenshot(path=str(root / "dist" / "many-files.png"))
for name in ["kept.h"] + [f"a_rather_long_header_{i}.h" for i in range(9)]:
    page.click(f'#cfiles [data-file="{name}"]')
    page.click("#cfiles [data-fileact=delete]")
    page.click("#cfiles [data-fileact=delete]")

def open_file(name, text):
    page.set_input_files("#inofile", {"name": name, "mimeType": "text/plain", "buffer": text.encode()})
    page.wait_for_timeout(300)


def tabs():
    return page.eval_on_selector_all("#cfiles [data-file]", "els => els.map(e => e.dataset.file)")


sketch = page.input_value("#csrc")
open_file("opened.h", "#pragma once\r\nint opened = 1;\r\n")
check("an opened header becomes a new tab", tabs() == ["", "opened.h"], tabs())
check("and shows its text", page.input_value("#csrc") == "#pragma once\nint opened = 1;\n")
open_file("Opened.h", "int opened = 2;\n")
check("opening it again goes to the same tab", tabs() == ["", "opened.h"], tabs())
open_file("My project.ino", sketch + "// again\n")
check("an opened sketch is the program, not the header", page.input_value("#csrc") == sketch + "// again\n")
page.click('#cfiles [data-file="opened.h"]')
check("the header is left as it was", page.input_value("#csrc") == "int opened = 2;\n")
open_file("my header.h", "int x;\n")
check("a header with a name no file can have is refused", "cannot be a file" in page.inner_text("#toast"))
check("and nothing is written over", tabs() == ["", "opened.h"] and page.input_value("#csrc") == "int opened = 2;\n")

page.click('#cfiles [data-file=""]')
page.fill("#csrc", "")
page.type("#csrc", '#include "op')
check("#include offers the files of the program", page.inner_text("#cofferlist").startswith("opened.h"))
page.keyboard.press("Enter")
check("and closes the quote", page.input_value("#csrc") == '#include "opened.h"')
page.fill("#csrc", "")
page.type("#csrc", "#include <Serv")
page.screenshot(path=str(root / "dist" / "include-offer.png"))
page.keyboard.press("Tab")
check("and the libraries", page.input_value("#csrc") == "#include <Servo.h>", page.input_value("#csrc"))
page.fill("#csrc", "")
page.type("#csrc", "#include <Servo.h>")
page.keyboard.press("Enter")
check("a finished line is left alone", page.input_value("#csrc") == "#include <Servo.h>\n", page.input_value("#csrc"))
page.fill("#csrc", sketch)
page.click('#cfiles [data-file="opened.h"]')
page.click("#cfiles [data-fileact=delete]")
page.click("#cfiles [data-fileact=delete]")

add("a.h")
page.click('#cfiles [data-file=""]')
open_file("one.ino", "// opened\n")
page.click('#cfiles [data-file="a.h"]')
page.click("#csrc")
page.keyboard.press("Control+z")
check("undo does not bring another file's text", page.input_value("#csrc") == "#pragma once\n", page.input_value("#csrc"))
page.click('#cfiles [data-file=""]')
page.click("#csrc")
page.keyboard.press("Control+z")
main = page.input_value("#csrc")
check("coming back, undo takes back its own opened file", "HC-SR04" in main, main[:80])
page.keyboard.press("Control+y")
check("and redo brings it in again", page.input_value("#csrc") == "// opened\n", page.input_value("#csrc"))
page.keyboard.press("Control+End")
page.keyboard.type("x")
page.keyboard.press("Control+z")
check("undo still works for what is typed", page.input_value("#csrc") == "// opened\n", page.input_value("#csrc"))
page.fill("#csrc", sketch)
page.click('#cfiles [data-file="a.h"]')
page.click("#cfiles [data-fileact=delete]")
page.click("#cfiles [data-fileact=delete]")

add("say.h")
check("a new header has its own tab", page.input_value("#csrc") == "#pragma once\n")
check("and is listed under the board", page.locator('#files [data-name="say.h"]').count() == 1)
page.fill("#csrc", '#pragma once\nvoid say() { Serial.println("from a file"); }\n')
page.press("#csrc", "Control+s")
page.click('#cfiles [data-file=""]')
page.fill("#csrc", '#include "say.h"\nvoid setup() {\n  Serial.begin(9600);\n  say();\n}\nvoid loop() {}\n')
page.press("#csrc", "Control+s")
page.click("#crun")
page.wait_for_function("document.querySelector('#cserial').textContent.includes('from a file')")
check("the sketch uses it", True)

page.fill("#csrc", '#include "say.h"\nvoid setup() {\n  s')
page.press("#csrc", "End")
page.keyboard.type("a")
offered = page.inner_text("#cofferlist")
check("a name from the other file is suggested", "say" in offered, offered)
page.screenshot(path=str(root.parent / "shots/complete-files.png"))
page.fill("#csrc", '#include "say.h"\nvoid setup() {\n  Serial.begin(9600);\n  say();\n}\nvoid loop() {}\n')
page.press("#csrc", "Control+s")

page.click('#cfiles [data-file="say.h"]')
page.fill("#csrc", "void say() {\n  oops();\n}\n")
page.press("#csrc", "Control+s")
page.click('#cfiles [data-file=""]')
check("a mistake names the file", "Line 2 of say.h" in page.inner_text("#cmsg"), page.inner_text("#cmsg"))
page.click("#cmsg button")
check("and a click opens it there", "on" in page.get_attribute('#cfiles [data-file="say.h"]', "class"))

page.click("#cfiles [data-fileact=rename]")
page.fill("#cfiles input", "talk.h")
page.press("#cfiles input", "Enter")
check("renaming keeps the text", "oops" in page.input_value("#csrc"))
add("TALK.h")
check("a name that differs only in capitals is refused", not page.query_selector('#cfiles [data-file="TALK.h"]'))
page.press("#cfiles input", "Escape")
page.click('#cfiles [data-file="talk.h"]')
page.reload()
page.wait_for_selector("#stage svg", state="attached")
kept = page.evaluate("Object.values(window.__pw.doc.files || {}).flatMap(Object.keys)")
check("the files survive a reload", kept == ["talk.h"], kept)
page.click('#modes [data-mode="code"]')
page.click('#cfiles [data-file="talk.h"]')
page.click("#cfiles [data-fileact=rename]")
page.click('#modes [data-mode="design"]')
page.click('#modes [data-mode="code"]')
check("a half typed name is gone after leaving", page.locator("#cfiles input").count() == 0)
page.click('#cfiles [data-file="talk.h"]')
page.click("#cfiles [data-fileact=delete]")
page.press("#csrc", "End")
page.keyboard.type(" ")
check("typing takes back an asked delete", "Delete talk.h" not in page.inner_text("#cfiles"))
page.click("#cfiles [data-fileact=delete]")
check("first delete press only asks", page.is_visible('#cfiles [data-file="talk.h"]'))
page.click("#cfiles [data-fileact=delete]")
check("the second deletes", not page.query_selector('#cfiles [data-file="talk.h"]'))

# a phone gives the editor the screen and leaves room for what the program prints
page.set_viewport_size({"width": 390, "height": 664})
page.click('#modes [data-mode="design"]')
page.click('#modes [data-mode="code"]')
page.wait_for_timeout(500)
shut = page.evaluate("document.body.dataset.sheet")
tall = page.locator("#cserial").bounding_box()["height"]
check("on a phone no panel covers the editor", shut == "", shut)
check("and the output shows some lines", tall >= 40, tall)
page.set_viewport_size({"width": 1500, "height": 900})

# a name that is taken is refused, and the file that has it keeps its text
add("first.h")
page.fill("#csrc", "int first = 1;\n")
page.press("#csrc", "Control+s")
add("second.h")
page.fill("#csrc", "int second = 2;\n")
page.press("#csrc", "Control+s")
add("first.h")
check("adding a taken name leaves that file alone", page.evaluate("JSON.stringify(window.__pw.doc).includes('int first = 1;')"))
page.press("#cfiles input", "Escape")
page.click('#cfiles [data-file="second.h"]')
page.click("#cfiles [data-fileact=rename]")
page.fill("#cfiles input", "first.h")
page.press("#cfiles input", "Enter")
check(
    "renaming onto a taken name replaces nothing",
    page.evaluate("['int first = 1;', 'int second = 2;'].every(t => JSON.stringify(window.__pw.doc).includes(t))"),
)
page.press("#cfiles input", "Escape")

# the same from a right-click in the list of files
page.click("#files [data-board]", button="right")
page.click('#ctx button:has-text("New file")')
page.fill("#cfiles input", "menu.h")
page.press("#cfiles input", "Enter")
check("a file is made from the board's menu", page.locator('#files [data-name="menu.h"]').count() == 1)
page.click('#files [data-name="menu.h"]', button="right")
page.click('#ctx button:has-text("Delete file")')
page.click("#cfiles [data-fileact=delete]")
check("and deleted from its own", page.locator('#files [data-name="menu.h"]').count() == 0)
check(
    "the editor's buttons keep one row",
    page.evaluate("document.querySelector('#code header').offsetHeight") < 60,
)
