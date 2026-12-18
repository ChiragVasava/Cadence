const path = require("node:path");
const fs = require("node:fs/promises");
const { promisify } = require("node:util");
const execFile = promisify(require("node:child_process").execFile);
const pending = new Map();
// Invalid embedded artwork can break Chromium's FLAC demuxer. Keep STREAMINFO
// and the original compressed frames, omitting optional metadata in the copy.
async function cleanFlac(file, temporary) {
  const input = await fs.open(file, "r");
  try {
    const header = Buffer.alloc(42);
    await input.read(header, 0, 42, 0);
    if (
      header.toString("ascii", 0, 4) !== "fLaC" ||
      header.readUInt32BE(4) !== 34
    )
      throw Error("Unexpected FLAC header");
    let offset = 42;
    const block = Buffer.alloc(4);
    for (;;) {
      if ((await input.read(block, 0, 4, offset)).bytesRead !== 4)
        throw Error("Incomplete FLAC metadata");
      offset += 4 + block.readUIntBE(1, 3);
      if (block[0] & 128) break;
    }
    header[4] = 128;
    await fs.writeFile(temporary, header);
    await require("node:stream/promises").pipeline(
      input.createReadStream({ start: offset, autoClose: false }),
      require("node:fs").createWriteStream(temporary, { flags: "a" }),
    );
  } finally {
    await input.close();
  }
}

// Keep at most three recent lossless conversions. No shell or user-supplied arguments.
async function convert(file, dir, name) {
  await fs.mkdir(dir, { recursive: true });
  const output = path.join(dir, name);
  try {
    await fs.access(output);
    return output;
  } catch {}
  const temporary = output + ".part";
  try {
    if (path.extname(file).toLowerCase() === ".flac")
      await cleanFlac(file, temporary);
    else
      await execFile(
        "ffmpeg.exe",
        [
          "-nostdin",
          "-loglevel",
          "error",
          "-y",
          "-protocol_whitelist",
          "file",
          "-i",
          file,
          "-map",
          "0:a:0",
          "-map_metadata",
          "-1",
          "-vn",
          "-c:a",
          "flac",
          "-compression_level",
          "0",
          "-f",
          "flac",
          temporary,
        ],
        { windowsHide: true, timeout: 120000 },
      );
    await fs.rename(temporary, output);
  } finally {
    await fs.unlink(temporary).catch(() => {});
  }
  const others = (await fs.readdir(dir)).filter(
    (f) => /^[0-9a-f]{32}-[0-9-]+\.flac$/.test(f) && f !== name,
  );
  const files = await Promise.all(
    others.map(async (f) => ({
      f,
      time: (await fs.stat(path.join(dir, f)).catch(() => ({ mtimeMs: 0 })))
        .mtimeMs,
    })),
  );
  for (const { f } of files.sort((a, b) => b.time - a.time).slice(2))
    await fs.unlink(path.join(dir, f)).catch(() => {});
  return output;
}
module.exports = async (file, db, id) => {
  const info = await fs.stat(file);
  const name = id + "-" + Math.floor(info.mtimeMs) + "-" + info.size + ".flac";
  if (!pending.has(name))
    pending.set(
      name,
      convert(file, path.join(path.dirname(db), "decoded"), name).finally(() =>
        pending.delete(name),
      ),
    );
  return pending.get(name);
};
