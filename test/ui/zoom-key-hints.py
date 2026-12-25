titles = [page.get_attribute(f'#zoom [data-z="{z}"]', "title") for z in "-0+"]
check("the zoom buttons name their keys", all(t.endswith(")") for t in titles), titles)
