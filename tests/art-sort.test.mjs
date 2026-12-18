import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import {
  mkdtemp,
  writeFile,
  stat,
  rm,
  readdir,
  utimes,
} from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import sharp from "sharp";
import backend from "../desktop/backend.cjs";
import { scan } from "../desktop/library.mjs";
import { preference, sortedTracks } from "../src/sort.mjs";

test("six sort modes, defaults, missing tags, direction and immutability", () => {
  const a = {
    id: "1",
    title: "Song 2",
    artist: "Beta",
    album: "A",
    date_modified: 30,
    date_created: 10,
    duration: 200,
    folder: "God",
  };
  const b = {
    id: "2",
    title: "Song 10",
    artist: "Alpha",
    album: "B",
    date_modified: 10,
    date_created: 20,
    duration: 40,
    folder: "God",
  };
  const rows = [a, b];
  for (const [key, first] of Object.entries({
    title: a,
    artist: b,
    album: a,
    date_modified: a,
    date_created: b,
    duration: b,
  })) {
    const sort = preference(key);
    assert.equal(sortedTracks(rows, sort)[0], first);
    assert.equal(
      sortedTracks(rows, preference(key, !sort.descending))[1],
      first,
    );
  }
  assert.deepEqual(rows, [a, b]);
  for (const direction of [true, false])
    assert.equal(
      sortedTracks(
        [a, { ...b, artist: "" }],
        preference("artist", direction),
      )[1].id,
      "2",
    );
  assert.deepEqual(preference("unsupported"), {
    key: "title",
    descending: false,
  });
});

// Small ID3v2.3 audio fixture with an embedded APIC front cover.
async function withArt(color) {
  const jpg = await sharp({
    create: { width: 300, height: 180, channels: 3, background: color },
  })
    .jpeg()
    .toBuffer();
  const data = Buffer.concat([Buffer.from("\x00image/jpeg\x00\x03\x00"), jpg]);
  const frame = Buffer.alloc(10);
  frame.write("APIC");
  frame.writeUInt32BE(data.length, 4);
  const header = Buffer.alloc(10);
  header.write("ID3\x03");
  let bytes = frame.length + data.length;
  for (let i = 9; i >= 6; i--) {
    header[i] = bytes & 127;
    bytes >>= 7;
  }
  const mp3 = Buffer.alloc(417);
  mp3.set([255, 251, 144, 100]);
  return Buffer.concat([header, frame, data, mp3, mp3, mp3]);
}
test("legacy SQLite migration, JPEG deduplication, warm scan, repair and eviction", async (t) => {
  const dir = await mkdtemp(path.join(os.tmpdir(), "cadence-art-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const dbPath = path.join(dir, "old.sqlite");
  const first = path.join(dir, "New_track.mp3"),
    second = path.join(dir, "Second.mp3");
  const data = await withArt("blue");
  await writeFile(first, data);
  await writeFile(second, data);
  const before = await stat(first);
  const db = new DatabaseSync(dbPath);
  db.exec(
    "CREATE TABLE tracks(id TEXT PRIMARY KEY,file TEXT UNIQUE,size INTEGER,mtimeMs REAL,title TEXT,artist TEXT,album TEXT,duration REAL,folder TEXT)",
  );
  db.prepare("INSERT INTO tracks VALUES(?,?,?,?,?,?,?,?,?)").run(
    "old",
    first,
    before.size,
    before.mtimeMs,
    "Legacy",
    "",
    "",
    0,
    "",
  );
  db.close();
  const events = [];
  const cold = await scan(dir, dbPath, (x) => events.push(x));
  assert.equal(events[0].tracks[0].title, "Legacy");
  assert.equal(cold.thumbnails, 1);
  const track = cold.tracks.find((t) => t.file === first);
  assert.equal(track.title, "New track");
  assert.equal(track.date_created, before.birthtimeMs);
  assert.equal(track.date_modified, before.mtimeMs);
  assert.ok(cold.tracks.every((t) => t.cover_path === track.cover_path));
  const { width, height, format } = await sharp(track.cover_path).metadata();
  assert.deepEqual([width, height, format], [120, 120, "jpeg"]);
  const warm = await scan(dir, dbPath);
  assert.deepEqual([warm.parsed, warm.thumbnails], [0, 0]);
  await rm(track.cover_path);
  // Exercise the actual worker and both desktop hosts' shared response path.
  let host;
  const repaired = await new Promise((resolve, reject) => {
    host = backend(dir, dbPath, (event) => {
      if (event.error) reject(new Error(event.error));
      else if (!event.busy) resolve(event);
    });
    host.scan();
  });
  assert.equal(repaired.thumbnails, 1);
  const row = repaired.tracks[0];
  assert.equal(row.cover_path, undefined);
  assert.equal(row.file, undefined);
  const response = await host.audio(
    new Request("cadence://cover/" + row.cover),
  );
  assert.equal(response.headers.get("Content-Type"), "image/jpeg");
  assert.equal(
    (await sharp(Buffer.from(await response.arrayBuffer())).metadata()).width,
    120,
  );
  assert.equal(
    (
      await host.audio(
        new Request("cadence://cover/" + "0".repeat(64) + ".jpg"),
      )
    ).status,
    404,
  );
  await writeFile(first, await withArt("red"));
  await utimes(first, new Date(), new Date(before.mtimeMs + 10000));
  const changed = await scan(dir, dbPath);
  assert.equal(changed.parsed, 1);
  assert.notEqual(
    changed.tracks.find((t) => t.file === first).cover_path,
    track.cover_path,
  );
  await rm(second);
  await scan(dir, dbPath);
  assert.equal((await readdir(path.dirname(track.cover_path))).length, 1);
});
