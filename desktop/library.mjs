import { DatabaseSync } from "node:sqlite";
import { readdir, stat, open } from "node:fs/promises";
import path from "node:path";
import { parseFile } from "music-metadata";
import { createHash } from "node:crypto";
import { openCovers } from "./covers.mjs";

// Both dates are Unix milliseconds, preserving the precision of Windows stat.
// A NULL date_modified marks a legacy row that still needs its first art scan.
export function migrate(db) {
  db.exec("BEGIN IMMEDIATE");
  try {
    const columns = new Set(
      db
        .prepare("PRAGMA table_info(tracks)")
        .all()
        .map((c) => c.name),
    );
    for (const [name, type] of Object.entries({
      date_modified: "REAL",
      date_created: "REAL",
      cover_path: "TEXT",
    })) {
      if (!columns.has(name))
        db.exec("ALTER TABLE tracks ADD COLUMN " + name + " " + type);
    }
    db.exec("COMMIT");
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}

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
        const { size, mtimeMs, birthtimeMs } = await stat(file);
        yield { file, size, mtimeMs, birthtimeMs };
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
    migrate(db);
    const all = db.prepare("SELECT * FROM tracks");
    const cached = new Map(all.all().map((t) => [t.file, t]));
    const snapshot = (rows) => ({
      tracks: rows.filter((t) => t.duration >= 0),
      skipped: rows
        .filter((t) => t.duration < 0)
        .map((t) => path.relative(root, t.file)),
    });
    if (cached.size) send({ ...snapshot([...cached.values()]), busy: true });
    const covers = await openCovers(dbPath);
    const save = db.prepare(`INSERT OR REPLACE INTO tracks
      (id,file,size,mtimeMs,title,artist,album,duration,folder,date_modified,date_created,cover_path)
      VALUES(?,?,?,?,?,?,?,?,?,?,?,?)`);
    const updateCreated = db.prepare(
      "UPDATE tracks SET date_created=? WHERE file=?",
    );
    const remove = db.prepare("DELETE FROM tracks WHERE file=?");
    const warnings = [];
    let count = 0,
      parsed = 0,
      untagged = 0;
    for await (const { file, size, mtimeMs, birthtimeMs } of files(
      root,
      warnings,
    )) {
      const old = cached.get(file);
      cached.delete(file);
      count++;
      if (
        old?.size === size &&
        old.mtimeMs !== null &&
        old.date_modified === mtimeMs &&
        covers.has(old.cover_path)
      ) {
        if (old.date_created !== birthtimeMs)
          updateCreated.run(birthtimeMs, file);
        continue;
      }
      let tags = {},
        duration = 0;
      try {
        const info = await parseFile(file, {
          duration: true,
          skipCovers: false,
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
      let coverPath = null,
        checked = mtimeMs;
      try {
        coverPath = await covers.save(tags.picture);
      } catch (error) {
        checked = null; // Retry transient cache/decoder failures on the next scan.
        if (!warnings.length) warnings.push("Cover cache: " + error.message);
      }
      const id = createHash("sha256").update(file).digest("hex").slice(0, 32);
      save.run(
        id,
        file,
        size,
        checked,
        tags.title?.trim() || fallbackTitle(file),
        tags.artist?.trim() || tags.albumartist || "",
        tags.album || "",
        duration,
        path.relative(root, path.dirname(file)).split(path.sep).join("/"),
        mtimeMs,
        birthtimeMs,
        coverPath,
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
    const rows = all.all();
    if (!warnings.length && parsed + cached.size > 0) await covers.prune(rows);
    const result = {
      ...snapshot(rows),
      thumbnails: covers.written,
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
