const http = require("node:http");
const { Readable } = require("node:stream");
const fs = require("node:fs");
const path = require("node:path");
const { randomBytes } = require("node:crypto");
const test = process.argv.includes("--smoke");
const dir = test
  ? path.resolve(".smoke")
  : path.join(process.env.LOCALAPPDATA, "Cadence");
fs.mkdirSync(dir, { recursive: true });
const port = process.argv.includes("--preview") ? 0 : test ? 47962 : 47961;
const prefix = "/" + randomBytes(24).toString("hex") + "/";
let output;
const { scan, audio, playlists } = require("./backend.cjs")(
  path.join(require("node:os").homedir(), "Music"),
  path.join(dir, "library.sqlite"),
  (data) => {
    output.write(JSON.stringify(data) + "\n");
    if (!data.busy) output.end();
  },
  test ? path.join(dir, "Playlists") : undefined,
);
const html = fs
  .readFileSync("dist/index.html", "utf8")
  .replace(
    "connect-src 'none'; media-src cadence:",
    "connect-src 'self'; media-src 'self'",
  )
  .replace("</head>", '<script src="./bridge.js"></script></head>');
const server = http.createServer(async (req, res) => {
  res.setHeader("Referrer-Policy", "no-referrer");
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("Cache-Control", "no-store");
  const fail = (code = 404) => {
    res.writeHead(code);
    res.end();
  };
  if (
    req.headers.host !== "127.0.0.1:" + server.address().port ||
    !req.url.startsWith(prefix)
  )
    return fail();
  const route = req.url.slice(prefix.length);
  if (route === "") {
    res.setHeader("Content-Type", "text/html; charset=utf-8");
    return res.end(html);
  }
  if (["app.js", "bridge.js", "style.css"].includes(route)) {
    res.setHeader(
      "Content-Type",
      route === "style.css" ? "text/css" : "text/javascript",
    );
    return fs
      .createReadStream(
        route === "bridge.js" ? "desktop/bridge.js" : "dist/" + route,
      )
      .pipe(res);
  }
  if (route === "playlists" && req.method === "POST") {
    if (req.headers["content-type"] !== "application/json") return fail(415);
    res.setHeader("Content-Type", "application/json");
    try {
      let body = "";
      req.setEncoding("utf8");
      for await (const chunk of req) {
        body += chunk;
        if (body.length > 4 * 1024 * 1024) return fail(413);
      }
      const result = await playlists(JSON.parse(body));
      return res.end(JSON.stringify(result));
    } catch (e) {
      res.statusCode = 400;
      return res.end(JSON.stringify({ error: e.message }));
    }
  }
  if (route === "scan" && req.method === "POST") {
    if (output && !output.writableEnded && !output.destroyed) return fail(409);
    output = res;
    res.setHeader("Content-Type", "application/x-ndjson");
    return scan();
  }
  if (
    /^track\/[a-f0-9]{32}(?:\?decode=1)?$/.test(route) ||
    /^cover\/[a-f0-9]{64}\.jpg$/.test(route)
  ) {
    const response = await audio(
      new Request("cadence://" + route, {
        method: req.method === "HEAD" ? "HEAD" : "GET",
        headers: { Range: req.headers.range || "" },
      }),
    );
    res.writeHead(response.status, Object.fromEntries(response.headers));
    if (!response.body) return res.end();
    const stream = Readable.fromWeb(response.body);
    res.on("close", () => stream.destroy());
    stream.on("error", () => res.destroy());
    return stream.pipe(res);
  }
  fail();
});
server.listen(port, "127.0.0.1", () =>
  console.log("http://127.0.0.1:" + server.address().port + prefix),
);
if (process.argv.includes("--hosted")) {
  process.stdin.resume();
  process.stdin.on("end", () => process.exit());
}
