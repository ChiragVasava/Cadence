import { test } from "node:test";
import assert from "node:assert/strict";
import {
  mkdtemp,
  mkdir,
  readFile,
  readdir,
  rm,
  writeFile,
  symlink,
} from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import playlists from "../desktop/playlists.cjs";
import backend from "../desktop/backend.cjs";
import { scan } from "../desktop/library.mjs";

async function setup(t) {
  const root = await mkdtemp(path.join(os.tmpdir(), "cadence-playlists-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const base = path.join(root, "Playlists");
  const library = new Map([
    ["a", path.join(root, "one.mp3")],
    ["b", path.join(root, "two.mp3")],
  ]);
  return { root, base, library, run: playlists(base, library) };
}

test("normal launches save in the profile even with an empty protected Music favourites folder", async (t) => {
  const { root, base, library } = await setup(t);
  const profile = path.join(root, "profile");
  await mkdir(profile);
  const legacy = path.join(base, "Favourites");
  await mkdir(legacy, { recursive: true });
  const launch = () => {
    const app = backend(root, path.join(profile, "library.sqlite"), () => {});
    for (const [id, file] of library) app.library.set(id, file);
    return app.playlists;
  };
  const run = launch();
  await run({ action: "add", name: "Favourites", ids: ["a"] });
  await run({ action: "create", name: "Road trip", ids: ["b"] });
  assert.deepEqual(await readdir(legacy), []);
  assert.deepEqual(await readdir(base), ["Favourites"]);
  assert.deepEqual(
    await readdir(path.join(profile, "Playlists")).then((names) =>
      names.sort(),
    ),
    ["Favourites", "Road trip"],
  );
  assert.deepEqual(await launch()({ action: "list" }), [
    { name: "Favourites", ids: ["a"], missing: 0 },
    { name: "Road trip", ids: ["b"], missing: 0 },
  ]);
});

test("edits preserve old Music manifests and empty profile playlists override old songs", async (t) => {
  const { root, base, library, run } = await setup(t);
  const name = "Old mix";
  await run({ action: "create", name, ids: ["a", "b"] });
  const local = path.join(root, "Local");
  const update = playlists(local, library, base);
  assert.deepEqual(
    await update({ action: "list" }),
    await run({ action: "list" }),
  );
  await assert.rejects(update({ action: "create", name }), /already exists/);
  assert.deepEqual((await update({ action: "remove", name, ids: ["a"] })).ids, [
    "b",
  ]);
  await update({ action: "remove", name, ids: ["b"] });
  const restarted = playlists(local, library, base);
  assert.deepEqual((await restarted({ action: "list" }))[1].ids, []);
  assert.deepEqual((await run({ action: "list" }))[1].ids, ["a", "b"]);
});

test("real scan IDs round trip through playlist folders without copying or modifying originals", async (t) => {
  const { root, base } = await setup(t);
  const db = path.join(root, "cache.sqlite");
  const original = path.join(root, "गीत #1.mp3");
  await writeFile(original, "original");
  const load = async () => {
    const { tracks } = await scan(root, db);
    assert.equal(tracks.length, 1);
    return playlists(base, new Map(tracks.map((t) => [t.id, t.file])));
  };
  const run = await load();
  const id = (await scan(root, db)).tracks[0].id;
  const name = "My mix 🎧";
  await run({ action: "create", name });
  await run({ action: "add", name, ids: [id, id] });
  await run({ action: "add", name: "Favourites", ids: [id] });
  assert.deepEqual(await readdir(path.join(base, name)), ["Cadence.m3u8"]);
  const manifest = path.join(base, name, "Cadence.m3u8");
  assert.deepEqual((await readFile(manifest, "utf8")).trim().split(/\r?\n/), [
    "#EXTM3U",
    "#Cadence",
    original,
  ]);
  const restarted = await load();
  assert.deepEqual(await restarted({ action: "list" }), [
    { name: "Favourites", ids: [id], missing: 0 },
    { name, ids: [id], missing: 0 },
  ]);
  await restarted({ action: "remove", name, ids: [id] });
  const [liked, empty] = await run({ action: "list" });
  assert.deepEqual(liked.ids, [id]);
  assert.deepEqual(empty.ids, []);
  assert.equal(await readFile(original, "utf8"), "original");
});

test("concurrent likes and edits retain unavailable paths until the songs return", async (t) => {
  const { run, library } = await setup(t);
  const name = "Favourites";
  await Promise.all(
    ["a", "b"].map((id) => run({ action: "add", name, ids: [id] })),
  );
  const a = library.get("a");
  library.delete("a");
  assert.deepEqual(await run({ action: "remove", name, ids: ["b"] }), {
    name,
    ids: [],
    missing: 1,
  });
  library.set("a", a);
  assert.deepEqual(await run({ action: "list" }), [
    { name, ids: ["a"], missing: 0 },
  ]);
});

test("reject invalid names, arbitrary paths, duplicate folders, links and unrelated files", async (t) => {
  const { root, base, run } = await setup(t);
  for (const name of [
    "",
    "..",
    "../escape",
    "a\\b",
    "a:b",
    "a.",
    "NUL",
    "CON.txt",
    "favourites",
    "Favourites",
  ])
    await assert.rejects(run({ action: "create", name }));
  await assert.rejects(
    run({ action: "create", name: "Bad", ids: ["C:\\other.mp3"] }),
  );
  await mkdir(base);
  const name = "Existing";
  await mkdir(path.join(base, name));
  const other = path.join(base, name, "Cadence.m3u8");
  await writeFile(other, "unrelated");
  await writeFile(path.join(base, "other.m3u8"), "unrelated");
  await assert.rejects(run({ action: "create", name }), /already exists/);
  await assert.rejects(
    run({ action: "add", name, ids: ["a"] }),
    /Not a Cadence/,
  );
  assert.equal(await readFile(other, "utf8"), "unrelated");
  const external = path.join(root, "other");
  await mkdir(external);
  await symlink(external, path.join(base, "Favourites"), "junction");
  await assert.rejects(
    run({ action: "add", name: "Favourites", ids: ["a"] }),
    /not links/,
  );
  assert.deepEqual(await readdir(external), []);
  assert.deepEqual(await run({ action: "list" }), [
    { name: "Favourites", ids: [], missing: 0 },
  ]);
});
