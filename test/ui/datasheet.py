# the datasheet: a name is asked for, and a PDF with all its pages comes out
page.click("#demos") if not page.locator("#gallery [data-demo]").first.is_visible() else None
page.click('#gallery [data-demo="555 blinker 2 Hz"]')
page.wait_for_timeout(300)
page.select_option("#exp", "pdf")
page.wait_for_selector("#pdfdlg[open]")
page.fill('#pdfform [name="title"]', "Blinker Şema")
page.fill('#pdfform [name="author"]', "Ulus Vatansever")
page.fill('#pdfform [name="description"]', "A 555 astable that blinks an LED twice a second.")
page.check('#pdfform [name="real"]')
with page.expect_download(timeout=60000) as got:
    page.click("#pdfform button.primary")
data = open(got.value.path(), "rb").read()
(root / "dist" / "datasheet.pdf").write_bytes(data)
check("a PDF with several pages", data.startswith(b"%PDF") and data.count(b"/Type /Page ") >= 7, data.count(b"/Type /Page "))
check("with the repository link", data.count(b"github.com/cvcvka5/perfwright-app") >= 7)
check("the details are kept", page.evaluate("window.__pw.doc.info.author") == "Ulus Vatansever")
