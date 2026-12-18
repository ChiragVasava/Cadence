import { DatabaseSync } from "node:sqlite";
import { readdir, stat, open } from "node:fs/promises";
import path from "node:path";
import { parseFile } from "music-metadata";
import { createHash } from "node:crypto";

const supported = /\.(mp3|flac|wav|m4a|aac|ogg)$/i;
async function isErrorPage(file) {
  const input = await open(file, "r");
  try {
    const buffer = Buffer.alloc(512);
    await input.read(buffer, 0, 512, 0);
    return /^\s*(?:<!doctype html|<html|deprecated:|fatal error:)/i.test(
      buffer.toString(),
    );
  } finally {
    await input.close();
  }
}
function fallbackTitle(file) {
  let name = path.parse(file).name;
  try {
    name = decodeURIComponent(name);
  } catch {}
  return name.replace(/_+/g, " ").trim() || path.basename(file);
}

async function* files(dir, warnings) {
  const entries = await readdir(dir, { withFileTypes: true });
  for (const item of entries) {
    const file = path.join(dir, item.name);
    if (item.isSymbolicLink()) continue;
    try {
      if (item.isDirectory()) yield* files(file, warnings);
      else if (item.isFile() && supported.test(file)) {
        const { size, mtimeMs } = await stat(file);
        yield { file, size, mtimeMs };
      }
    } catch (e) {
      warnings.push(e.message);
    }
  }
}

export async function scan(root, dbPath, send = () => {}) {
  const db = new DatabaseSync(dbPath);
  try {
    db.exec(
      "PRAGMA journal_mode=WAL; PRAGMA synchronous=NORMAL; CREATE TABLE IF NOT EXISTS tracks(id TEXT PRIMARY KEY, file TEXT UNIQUE, size INTEGER, mtimeMs REAL, title TEXT, artist TEXT, album TEXT, duration REAL, folder TEXT)",
    );
    const all = db.prepare("SELECT * FROM tracks");
    const cached = new Map(all.all().map((t) => [t.file, t]));
    const snapshot = (rows) => ({
      tracks: rows.filter((t) => t.duration >= 0),
      skipped: rows
        .filter((t) => t.duration < 0)
        .map((t) => path.relative(root, t.file)),
    });
    if (cached.size) send({ ...snapshot([...cached.values()]), busy: true });
    const save = db.prepare(
      "INSERT OR REPLACE INTO tracks VALUES(?,?,?,?,?,?,?,?,?)",
    );
    const remove = db.prepare("DELETE FROM tracks WHERE file=?");
    const warnings = [];
    let count = 0,
      parsed = 0,
      untagged = 0;
    for await (const { file, size, mtimeMs } of files(root, warnings)) {
      const old = cached.get(file);
      cached.delete(file);
      count++;
      if (old?.size === size && old.mtimeMs === mtimeMs) continue;
      let tags = {},
        duration = 0;
      try {
        const info = await parseFile(file, {
          duration: true,
          skipCovers: true,
        });
        tags = info.common;
        duration = Number.isFinite(info.format.duration)
          ? info.format.duration
          : 0;
      } catch {
        untagged++;
      }
      if (!duration && (await isErrorPage(file).catch(() => false)))
        duration = -1;
      const id = createHash("sha256").update(file).digest("hex").slice(0, 32);
      save.run(
        id,
        file,
        size,
        mtimeMs,
        tags.title?.trim() || fallbackTitle(file),
        tags.artist?.trim() || tags.albumartist || "",
        tags.album || "",
        duration,
        path.relative(root, path.dirname(file)).split(path.sep).join("/"),
      );
      parsed++;
      if (parsed % 200 === 0) send({ busy: true, count });
    }
    // A failed directory read is not evidence that a song was deleted.
    if (!warnings.length) {
      db.exec("BEGIN");
      for (const file of cached.keys()) remove.run(file);
      db.exec("COMMIT");
    }
    const result = {
      ...snapshot(all.all()),
      busy: false,
      parsed,
      count,
      untagged,
      error: warnings[0],
    };
    send(result);
    return result;
  } finally {
    db.close();
  }
}
