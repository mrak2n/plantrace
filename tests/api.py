import base64
import json
import os
from urllib.request import Request, urlopen
from urllib.error import HTTPError
from pathlib import Path
from PIL import Image
import yaml
import jsonschema

url = "http://127.0.0.1:"+os.getenv("API_PORT","8081")
spec = yaml.safe_load(Path("api/openapi.yaml").read_text())
schema = {"components":spec["components"],"$ref":"#/components/schemas/Result"}
assert json.load(urlopen(url+"/health",timeout=5))["status"]=="ok"


def post(body,status,kind="application/json"):
    req = Request(url+"/v1/trace",data=body,headers={"Content-Type":kind})
    try:
        response = urlopen(req,timeout=10)
    except HTTPError as exc:
        response = exc
    assert response.status==status, response.status
    return json.load(response)


for name,expected in [("S01-rectangle.png","review"),("S03-faint.png","retry")]:
    im = Image.open(Path("docs/quality/golden-dataset")/name).convert("L")
    data = dict(width=im.width,height=im.height,pixels=base64.b64encode(im.tobytes()).decode())
    result = post(json.dumps(data).encode(),200)
    jsonschema.validate(result,schema)
    assert result["status"]==expected
assert post(b"{",400)["error"]=="invalid_input"
assert post(b'{"width":2,"height":2,"pixels":"AA=="}',400)["error"]=="pixels"
assert post(b"x",415,"text/plain")["error"]=="json_required"
assert post(b" "*2200001,413)["error"]=="size"
print("API health, review, retry, schemas, 400, 413, 415 OK")
