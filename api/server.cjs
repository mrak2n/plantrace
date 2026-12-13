const http = require("node:http");
const { extract } = require("../frontend/core.js");
const max = 2200000;
http
  .createServer(async (req, res) => {
    function send(status, value) {
      res.writeHead(status, {
        "Content-Type": "application/json; charset=utf-8",
        "Cache-Control": "no-store",
      });
      res.end(JSON.stringify(value));
    }
    if (req.method === "GET" && req.url === "/health")
      return send(200, { status: "ok" });
    if (req.method !== "POST" || req.url !== "/v1/trace")
      return send(404, { error: "route" });
    if (req.headers["content-type"]?.split(";")[0] !== "application/json")
      return send(415, { error: "json_required" });

    try {
      let size = 0;
      const chunks = [];
      for await (const chunk of req) {
        size += chunk.length;
        if (size <= max) chunks.push(chunk);
      }
      if (size > max) return send(413, { error: "size" });
      const body = JSON.parse(Buffer.concat(chunks).toString("utf8"));
      const { width: w, height: h, pixels } = body;
      if (
        Object.keys(body).length !== 3 ||
        ![w, h].every((n) => Number.isInteger(n) && n >= 1 && n <= 1600) ||
        w * h > 1600000 ||
        typeof pixels !== "string"
      )
        return send(400, { error: "shape" });
      const gray = Buffer.from(pixels, "base64");
      if (gray.length !== w * h || gray.toString("base64") !== pixels)
        return send(400, { error: "pixels" });
      send(200, extract(gray, w, h));
    } catch {
      send(400, { error: "invalid_input" });
    }
  })
  .listen(8081, process.env.BIND || "127.0.0.1");
