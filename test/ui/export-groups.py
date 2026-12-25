n = page.evaluate("document.querySelectorAll('#exp optgroup option').length")
check("the export menu is grouped", page.evaluate("document.querySelectorAll('#exp optgroup').length") == 5)
check("and every export is in a group", n == page.evaluate("document.querySelectorAll('#exp option').length") - 1, str(n))
