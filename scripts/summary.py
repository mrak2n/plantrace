"""Regression gates for the 32 development cases. Timing is informational."""
import json
import statistics
import sys
from pathlib import Path

cases = [json.loads(x) for x in Path("docs/quality/golden-dataset/cases.jsonl").read_text().splitlines()]
rows = [json.loads(x) for x in Path(sys.argv[1] if len(sys.argv)>1 else "docs/experiments/lab2.jsonl").read_text().splitlines()]
assert len(cases)==32 and len(rows)==64
for method in ("free","axis"):
    group = {x["id"]:x for x in rows if x["method"]==method}
    assert set(group)=={c["id"] for c in cases}
    readable = [group[c["id"]] for c in cases if c["status"]=="review"]
    misses = [k for k,v in group.items() if not v["pass"]]
    metrics = [statistics.mean(x[k] for x in readable) for k in ("p","r")]
    print(method,32-len(misses),"/32, readable",sum(x["pass"] for x in readable),"/25",
          "macro P/R",metrics,"misses",misses)
    if method=="free":
        assert set(misses)<={"S02","S17","S22","S24"}
        assert min(metrics)>=0.9
        assert all(group[c["id"]]["diag"] for c in cases if c["diagonal"])
        assert all(not x["out"]["labels"] for x in group.values())
