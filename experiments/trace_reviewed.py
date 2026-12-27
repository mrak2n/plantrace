"""Offline sensitivity test on the currently reviewed train subset. Never deploy."""

import argparse
import json
from pathlib import Path

from annotation.store import ROOT, Store, check_groups
from baseline import score, summarize
from evals import checked_image, validate
from plantrace.engine import BETA, analyze
from train import fit_probes


def compare(cases, store):
    rows = store.rows()
    check_groups(rows)
    train = [r for r in rows if r["split"] == "train" and r["approved"]]
    dev = [r for r in json.loads(cases.read_text()) if r["split"] == "dev"]
    if not train or not dev:
        raise ValueError("Нужны проверенные train и dev")
    validate(train + dev)
    for row in train:
        store.verify(row, True)
    fitted = fit_probes(store.dataset / "index.csv", train)
    fitted["versions"] = {r["id"]: r["version"] for r in train}
    result = {"candidate": fitted, "base_beta": BETA}
    for key, beta in (("current", BETA), ("reviewed", fitted["beta"])):
        samples = []
        for row in dev:
            report, files = analyze(checked_image(cases, row), beta=beta)
            samples.append(score(row, report, files))
        result[key] = {"summary": summarize(samples), "rows": samples}
        print(key, result[key]["summary"], flush=True)
    return result


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("cases", type=Path)
    parser.add_argument("output", type=Path)
    args = parser.parse_args()
    store = Store(ROOT.parent.parent / "dataset", ROOT.parent / "private/review")
    result = compare(args.cases, store)
    with args.output.open("x") as f:
        json.dump(result, f, ensure_ascii=False, indent=2)
