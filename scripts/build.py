"""Build from an explicit allowlist. No source plans from users enter this tree."""
from pathlib import Path
import base64
import json
import sys

root = Path(__file__).resolve().parents[1]
dst = Path(sys.argv[1]) if len(sys.argv)>1 else root/"dist"
dst.mkdir(parents=True,exist_ok=True)
hello = (root/"frontend/hello.html").read_text()
cases = root/"docs/quality/golden-dataset"
sample = base64.b64encode((cases/"S01-rectangle.png").read_bytes()).decode()
out = json.loads((root/"docs/experiments/lab1.jsonl").read_text().splitlines()[0])["out"]
lines = []
for item in out["segments"]:
    x,y = item["a"]
    X,Y = item["b"]
    style = {"wall":'stroke="#18292a" stroke-width="12"', "window":'stroke="#148483" stroke-width="5"',
             "door":'stroke="#987149" stroke-width="3" stroke-dasharray="6 6"'}[item["kind"]]
    lines.append(f'<line x1="{x}" y1="{y}" x2="{X}" y2="{Y}" {style}/>')
hello = hello.replace("{{image}}",sample).replace("{{lines}}","".join(lines))
(dst/"hello.html").write_text(hello)
(dst/"index.html").write_text(hello)
(dst/"health.json").write_text('{"status":"ok","project":"plantrace"}\n')

ui = root/"frontend/prototype"
samples = ["data:image/png;base64,"+base64.b64encode(next(cases.glob(f"S{i:02}-*.png")).read_bytes()).decode() for i in [1,2,3]]
samples.append("data:image/png;base64,"+base64.b64encode((root/"docs/experiments/outline.png").read_bytes()).decode())
html = (ui/"index.html").read_text()
for key,value in {"css":(ui/"style.css").read_text(),"samples":json.dumps(samples),
                  "core":(root/"frontend/core.js").read_text(),"app":(ui/"editor.js").read_text()}.items():
    html = html.replace("{{"+key+"}}",value)
(dst/"index.html").write_text(html)
