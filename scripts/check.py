"""Offline lint, format guards, link checks, unit tests and static build."""
import ast
import json
import re
import subprocess as sp
import sys
from pathlib import Path

root = Path(__file__).resolve().parents[1]
files = sp.check_output(["git","ls-files","-z"],cwd=root).decode().split("\0")
for name in filter(None,files):
    path = root/name
    if path.suffix in (".png",".jpg",".svg"):
        continue
    text = path.read_text()
    assert text.endswith("\n") and all(s==s.rstrip() for s in text.splitlines()), name
    if path.suffix==".py":
        ast.parse(text,filename=name)
    if path.suffix in (".js",".cjs"):
        sp.run(["node","--check",path],check=True)
    if path.suffix in (".json",".ipynb"):
        json.loads(text)
    if path.suffix==".jsonl":
        for line in text.splitlines():
            json.loads(line)
    if path.suffix==".md":
        for link in re.findall(r"\]\(([^ )]+)",text):
            if "://" not in link and not link.startswith("#"):
                assert (path.parent/link.split("#")[0]).exists(), (name,link)
    assert path.suffix not in (".docx",".pem",".key",".pdf"),name
sp.run(["node","--test",*map(str,sorted((root/"tests").glob("*.test.cjs")))],check=True)
sp.run([sys.executable,root/"scripts/build.py"],check=True)
assert "Plantrace" in (root/"dist/index.html").read_text()
print("OK: syntax, formatting, internal links, tests, static build")
