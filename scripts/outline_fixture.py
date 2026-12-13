from pathlib import Path
from math import hypot, sin
from PIL import Image, ImageDraw

root = Path(__file__).resolve().parents[1]/"docs/experiments"
vertices = [(98,72),(610,72),(610,305),(464,428),(98,428)]
for closed in [False,True]:
    image = Image.new("L",(720,500),248)
    pen = ImageDraw.Draw(image)
    for (x,y),(X,Y) in zip(vertices,vertices[1:]+vertices[:int(closed)]):
        n = round(hypot(X-x,Y-y))
        points = []
        for i in range(n+1):
            t = i/n
            jitter = (1.3*sin(i/17)+0.6*sin(i/5))*sin(3.14159*t)
            points.append((round(x+(X-x)*t+jitter),round(y+(Y-y)*t+jitter)))
        pen.line(points,45,width=3)
    image.save(root/("outline.png" if closed else "open.png"))
