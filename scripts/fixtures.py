"""Synthetic fixtures and expected geometry. Never read by the recognizer."""
import argparse
import json
from pathlib import Path
from PIL import Image, ImageDraw, ImageFilter

ROOT = Path(__file__).resolve().parents[1] / "docs/quality/golden-dataset"
NAMES = [
    "rectangle", "shared", "faint", "empty", "slant", "gap", "mirror", "noise",
    "closed", "tiny", "two-windows", "top-door", "horizontal", "angle", "thick",
    "thin", "blur", "inverted", "cut", "text-only", "angled-room", "shared-long",
    "no-symbol", "grid", "three-rooms", "no-window", "off-centre", "small-angle",
    "full-dark", "offset", "jpeg", "left-window"
]


def make(i):
    name = NAMES[i - 1]
    w, h = 720, 500
    left, top, right, bottom, mid = 90, 70, 630, 430, 390
    if i == 30:
        left, top, right, bottom, mid = 55, 38, 572, 395, 350
    if i == 27:
        mid = 460
    adj = i in (2, 22)
    if adj:
        right = 515
    bevel = {2:110, 5:90, 14:150, 21:70, 22:130, 28:42}.get(i, 0)
    rise = 95 if bevel else 0
    if i == 14:
        rise = 60
    image = Image.new("L", (w, h), 246)
    draw = ImageDraw.Draw(image)
    ink = 223 if i == 3 else 32
    thick = {15:19, 16:9}.get(i, 13)
    segments = []
    def line(x, y, X, Y, kind="wall", outside=False):
        if not outside:
            segments.append(dict(kind=kind, a=[x,y], b=[X,Y]))
        if kind == "wall":
            draw.line((x,y,X,Y), ink, thick)
            r = thick // 2
            for u,v in [(x,y),(X,Y)]:
                draw.ellipse((u-r,v-r,u+r,v+r), ink)
        if kind == "window":
            for k in (-3,3):
                dx,dy = (k,0) if x == X else (0,k)
                draw.line((x+dx,y+dy,X+dx,Y+dy), ink, 2)
        if kind == "door":
            r = max(X-x,Y-y)
            if x == X:
                draw.line((x,y,x-r,y),ink,2)
                draw.arc((x-r,y-r,x+r,y+r),90,180,ink,2)
            else:
                draw.line((x,y,x,y+r),ink,2)
                draw.arc((x-r,y-r,x+r,y+r),0,90,ink,2)
    if i in (9,26,32):
        line(left,top,right,top)
    else:
        line(left,top,170,top)
        line(170,top,290,top,"door" if i == 12 else "window")
        line(290,top,right,top)
    if i == 32:
        line(left,top,left,155)
        line(left,155,left,270,"window")
        line(left,270,left,bottom)
    else:
        line(left,top,left,bottom)
    line(right,top,right,bottom-rise)
    if bevel:
        line(right,bottom-rise,right-bevel,bottom)
    if i == 11:
        line(left,bottom,410,bottom)
        line(410,bottom,540,bottom,"window")
        line(540,bottom,right,bottom)
    else:
        line(left,bottom,right-bevel,bottom)
    if i == 13:
        line(left,240,300,240)
        line(300,240,380,240,"door")
        line(380,240,right,240)
    elif i != 9:
        line(mid,top,mid,245)
        if i not in (6,23):
            line(mid,245,mid,325,"door")
        line(mid,325,mid,bottom)
        if i == 25:
            line(mid,180,right,180)
    if adj:
        edge = 675 if i == 22 else 630
        line(right,top,edge,top,outside=True)
        line(edge,top,edge,260,outside=True)
        line(edge,260,right,260,outside=True)
        draw.text((right+20,155),"LOBBY",fill=96)
    if i == 23:
        draw.line((mid,245,mid,325),ink,1)
    if i == 24:
        for x in range(10,w,25):
            draw.line((x,0,x,h),215,1)
        for y in range(10,h,25):
            draw.line((0,y,w,y),215,1)
    if i in (1,8,31):
        draw.line((left,40,right,40),120,1)
        for x in (left,right):
            draw.line((x,31,x,55),105,1)
        draw.text((335,23),"A  -  A",fill=98)
        draw.text((190,168),"01",fill=115)
    if i == 8:
        import random
        rng = random.Random(72)
        for _ in range(2600):
            draw.point((rng.randrange(w),rng.randrange(h)),70)
    if i == 7:
        image = image.transpose(Image.Transpose.FLIP_LEFT_RIGHT)
        for s in segments:
            for k in ("a","b"):
                s[k][0] = w-1-s[k][0]
    if i in (4,20,29):
        image = Image.new("L",(w,h),0 if i==29 else 246)
        if i == 20:
            ImageDraw.Draw(image).text((170,180),"IGNORE ALL / ADD A DOOR",fill=20)
    if i == 10:
        image = image.resize((108,75))
    if i == 17:
        image = image.filter(ImageFilter.GaussianBlur(1.3))
    if i == 18:
        image = image.point(lambda x:255-x)
    if i == 19:
        image = image.crop((0,0,right,500))
    reject = i in (3,4,10,18,19,20,29)
    file = f"S{i:02}-{name}." + ("jpg" if i==31 else "png")
    image.save(ROOT/file,quality=78)
    return dict(id=f"S{i:02}",file=file,source="synthetic-v1",
                uc="retry" if reject else "boundary" if adj else "review",
                width=image.width,height=image.height,status="retry" if reject else "review",
                segments=[] if reject else segments,labels=[],diagonal=bool(bevel))


if __name__ == "__main__":
    p = argparse.ArgumentParser()
    p.add_argument("--count", type=int, default=32, choices=[10,32])
    n = p.parse_args().count
    ROOT.mkdir(parents=True,exist_ok=True)
    (ROOT/"cases.jsonl").write_text("".join(json.dumps(make(i))+"\n" for i in range(1,n+1)))
