from PIL import Image, ImageChops
from pathlib import Path
import json

root = Path("evidence")
spec = json.loads(Path("docs/quality/golden-dataset/ui.json").read_text())[0]
im = Image.open(root/"export.png")
assert im.format=="PNG" and list(im.size)==spec["png"]
rgb = im.convert("RGB")
assert min(rgb.getpixel((40,40)))==255
assert max(rgb.getpixel((180,400)))<100
assert min(rgb.crop((325,390,555,490)).getextrema()[0])<100, "missing label ink"
assert rgb.getpixel((670,80))==(255,255,255), "dimension line leaked"
assert ImageChops.difference(rgb,Image.open(root/"corrected.png").convert("RGB")).getbbox()
print("PNG decoded, size, wall, label ink, background and distinct corrected export verified")
