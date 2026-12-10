"""Decode real files to luma. Node sees the expected answers only in the scorer."""
import base64
import json
from pathlib import Path
import subprocess
from PIL import Image

root = Path(__file__).resolve().parents[1]
folder = root / "docs/quality/golden-dataset"
cases = []
for line in (folder / "cases.jsonl").read_text().splitlines():
    case = json.loads(line)
    with Image.open(folder/case["file"]) as image:
        assert image.size == (case["width"], case["height"])
        case["pixels"] = base64.b64encode(image.convert("L").tobytes()).decode()
    cases.append(case)
subprocess.run(["node", str(root/"scripts/score.cjs")],
               input=json.dumps(cases), text=True, check=True)
