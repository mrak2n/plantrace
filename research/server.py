"""Loopback-only experimental model adapter. No logging of plans or persistence."""

import io
import json
import sys
import time
from http.server import BaseHTTPRequestHandler, HTTPServer

import numpy as np
from hourglass import floor
from PIL import Image, UnidentifiedImageError
from vector import segments

LIMIT = 5_000_000


def process(data, model):
    with Image.open(io.BytesIO(data), formats=["WEBP", "JPEG", "PNG"]) as src:
        w, h = src.size
        if w * h > 12_000_000 or max(w, h) > 6000 or getattr(src, "n_frames", 1) != 1:
            raise ValueError
        scale = min(1.0, 960 / max(w, h))
        w, h = round(w * scale), round(h * scale)
        if min(w, h) < 160:
            return retry("Снимите план крупнее и целиком.")
        white = Image.new("RGBA", src.size, "white")
        white.alpha_composite(src.convert("RGBA"))
        img = np.asarray(white.convert("RGB").resize((w, h), Image.Resampling.BILINEAR))
    if np.ptp(np.percentile(img.mean(axis=2), [0.5, 85])) < 48:
        return retry("Усильте контраст или повторите снимок без бликов.")
    mask, _ = model(img)
    lines = segments(mask)
    if len(lines) < 3 or len(lines) > 500 or (mask > 0).mean() > 0.55:
        return retry("Выберите одну квартиру, оставьте поля и проверьте резкость.")
    return {
        "status": "diagnostic",
        "width": w,
        "height": h,
        "segments": lines,
        "outline": [],
        "labels": [],
        "export": False,
        "message": "Граница, разрывы и типы проёмов не проверены. Экспорт отключён.",
    }


def retry(message):
    return {
        "status": "retry",
        "message": message,
        "segments": [],
        "outline": [],
        "labels": [],
        "export": False,
    }


class Handler(BaseHTTPRequestHandler):
    def log_message(self, *args):
        pass

    def reply(self, status, data):
        body = json.dumps(data, ensure_ascii=False).encode()
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        if self.path == "/health":
            return self.reply(200, {"status": "ok"})
        self.reply(404, {"error": "path"})

    def do_POST(self):
        if self.path != "/research/segments":
            return self.reply(404, {"error": "path"})
        if self.headers.get("Origin") or self.headers.get("Transfer-Encoding"):
            return self.reply(400, {"error": "unsupported request"})
        if self.headers.get("Content-Type") not in (
            "image/webp",
            "image/jpeg",
            "image/png",
        ):
            return self.reply(415, {"error": "media"})
        try:
            n = int(self.headers.get("Content-Length", "0"))
            if not 0 < n <= LIMIT:
                return self.reply(413, {"error": "size"})
            data = self.rfile.read(n)
            start = time.perf_counter()
            result = process(data, self.server.infer)
            result["server_ms"] = round((time.perf_counter() - start) * 1000, 2)
            self.reply(200, result)
        except (
            ValueError,
            UnidentifiedImageError,
            Image.DecompressionBombError,
            OSError,
        ):
            self.reply(400, {"error": "invalid raster"})

    def setup(self):
        super().setup()
        self.connection.settimeout(10)


if __name__ == "__main__":
    with HTTPServer(("127.0.0.1", 8791), Handler) as server:
        server.infer = floor(sys.argv[1])
        print("Ready on 127.0.0.1:8791", flush=True)
        server.serve_forever()
