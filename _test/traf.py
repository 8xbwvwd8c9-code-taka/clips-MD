import json, sys, os, trafilatura, time
base = r"I:\815\clipper\_test\html"
urls = json.load(open(r"I:\815\clipper\_test\bench-urls.json", encoding="utf-8"))
for i, url in enumerate(urls):
    p = os.path.join(base, str(i) + ".html")
    if not os.path.exists(p):
        print(json.dumps({"i": i, "url": url[:48], "trafilatura": "MISSING"}))
        continue
    html = open(p, encoding="utf-8", errors="ignore").read()
    t0 = time.time()
    out = trafilatura.extract(html, output_format="markdown", include_links=False, include_tables=True, url=url) or ""
    print(json.dumps({"i": i, "url": url[:48], "trafilatura": len(" ".join(out.split())), "ms": int((time.time() - t0) * 1000)}))