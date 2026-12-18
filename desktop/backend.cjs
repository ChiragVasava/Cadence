const path = require("node:path");
const { Worker } = require("node:worker_threads");
const { createReadStream } = require("node:fs");
const { stat } = require("node:fs/promises");
const { Readable } = require("node:stream");
function backend(root, db, send) {
  let worker;
  const library = new Map();
  function scan() {
    if (worker) {
      worker.once("exit", scan);
      return;
    }

    worker = new Worker(path.join(__dirname, "worker.mjs"), {
      workerData: { root, db },
    });
    worker.on("message", ({ tracks, ...state }) => {
      if (!tracks) {
        send(state);
        return;
      }
      library.clear();
      const rows = tracks.map(({ file, size, mtimeMs, ...row }) => {
        library.set(row.id, file);
        return { ...row, ext: path.extname(file).slice(1).toLowerCase() };
      });
      send({ ...state, tracks: rows });
    });
    worker.on("error", (e) => send({ error: e.message, busy: false }));
    worker.on("exit", () => {
      worker = null;
    });
  }
  const types = {
    ".mp3": "audio/mpeg",
    ".m4a": "audio/mp4",
    ".flac": "audio/flac",
    ".ogg": "audio/ogg",
    ".wav": "audio/wav",
    ".aac": "audio/aac",
  };
  async function audio(request) {
    const url = new URL(request.url);
    const id = url.pathname.slice(1);
    let file = library.get(id);
    if (!file || url.hostname !== "track")
      return new Response(null, { status: 404 });
    try {
      if (url.searchParams.has("decode"))
        file = await require("./decode.cjs")(file, db, id);
      const { size } = await stat(file);
      const range = /^bytes=(\d+)-(\d*)$/.exec(
        request.headers.get("Range") || "",
      );
      const start = range ? Number(range[1]) : 0;
      const end = range?.[2] ? Math.min(Number(range[2]), size - 1) : size - 1;
      if (start > end)
        return new Response(null, {
          status: 416,
          headers: { "Content-Range": "bytes */" + size },
        });
      const headers = {
        "Content-Type": types[path.extname(file).toLowerCase()],
        "Accept-Ranges": "bytes",
        "Content-Length": String(end - start + 1),
        "Cache-Control": "no-store",
      };
      if (range)
        headers["Content-Range"] = "bytes " + start + "-" + end + "/" + size;
      const body =
        request.method === "HEAD"
          ? null
          : Readable.toWeb(createReadStream(file, { start, end }));
      return new Response(body, { headers, status: range ? 206 : 200 });
    } catch {
      return new Response(null, { status: 404 });
    }
  }

  return { scan, audio, library };
}
module.exports = backend;
