import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, writeFile, rm, rename } from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import { scan } from "../desktop/library.mjs";
import { inside, startQueue, moveNext, advance } from "../src/queue.mjs";
import backend from "../desktop/backend.cjs";

test("parent includes descendants, not similarly named siblings", () => {
  const rows = ["God", "God/Krishna", "Gods", "Hindi"].map((folder) => ({
    folder,
  }));
  assert.equal(rows.filter((t) => inside(t, "God")).length, 2);
  assert.equal(rows.filter((t) => inside(t, "God/Krishna")).length, 1);
  assert.equal(rows.filter((t) => inside(t, "")).length, 4);
});
test("shuffle and Play Next keep a unique queue", () => {
  const keys = ["a", "b", "c", "d"];
  const mixed = startQueue(keys, "c", true);
  assert.equal(mixed[0], "c");
  assert.deepEqual(mixed.slice().sort(), keys);
  assert.deepEqual(moveNext(keys, "b", "d"), ["a", "b", "d", "c"]);
  assert.deepEqual(moveNext(keys, "b", "a"), ["b", "a", "c", "d"]);
});
test("repeat modes, manual skip and boundary behavior", () => {
  const keys = ["a", "b"];
  assert.equal(advance(keys, "b", 1, 0, true), null);
  assert.equal(advance(keys, "b", 1, 1, true), "a");
  assert.equal(advance(keys, "a", -1, 1), "b");
  assert.equal(advance(keys, "a", 1, 2, true), "a");
  assert.equal(advance(keys, "a", 1, 2), "b");
});
test("scan, cached startup, edits, rename, delete and byte range seeking", async (t) => {
  const dir = await mkdtemp(path.join(os.tmpdir(), "cadence-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const db = path.join(dir, "test.sqlite");
  const folder = path.join(dir, "God", "Krishna");
  await mkdir(folder, { recursive: true });
  const file = path.join(folder, "one.MP3");
  for (const ext of ["MP3", "wav", "ogg", "m4a", "aac", "flac", "mp4", "txt"])
    await writeFile(path.join(folder, "one." + ext), "abcdef");
  const first = await scan(dir, db);
  assert.equal(first.count, 6);
  assert.equal(first.parsed, 6);
  assert.equal(first.tracks[0].folder, "God/Krishna");
  const events = [];
  assert.equal((await scan(dir, db, (x) => events.push(x))).parsed, 0);
  assert.equal(events[0].tracks.length, 6);
  await writeFile(file, "abcdefg");
  assert.equal((await scan(dir, db)).parsed, 1);
  const { library, audio } = backend(dir, db, () => {});
  library.set("sample", file);
  const response = await audio(
    new Request("cadence://track/sample", { headers: { Range: "bytes=2-4" } }),
  );
  assert.equal(response.status, 206);
  assert.equal(await response.text(), "cde");
  assert.equal(
    (await audio(new Request("cadence://track/unknown"))).status,
    404,
  );
  await rename(file, path.join(folder, "two.mp3"));
  assert.equal((await scan(dir, db)).tracks.length, 6);
  await rm(path.join(folder, "two.mp3"));
  assert.equal((await scan(dir, db)).tracks.length, 5);
  await writeFile(file, "<!DOCTYPE html><html>download failed</html>");
  const result = await scan(dir, db);
  assert.equal(result.skipped.length, 1);
  assert.equal(result.tracks.length, 5);
  assert.equal((await scan(dir, db)).parsed, 0);
});
