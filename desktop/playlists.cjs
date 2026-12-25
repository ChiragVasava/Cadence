const fs = require("node:fs/promises");
const path = require("node:path");
const { randomUUID } = require("node:crypto");

const favourites = "Favourites";
const header = "#EXTM3U\r\n#Cadence\r\n";
const invalid =
  /[<>:"/\\|?*\x00-\x1f]|[. ]$|^(con|prn|aux|nul|com[1-9¹²³]|lpt[1-9¹²³]) *(?:\.|$)/i;

function valid(name) {
  return (
    typeof name === "string" &&
    name &&
    name.length <= 100 &&
    name === name.trim() &&
    !invalid.test(name)
  );
}
async function directory(dir, create) {
  if (create)
    await fs.mkdir(dir).catch((e) => {
      if (e.code !== "EEXIST") throw e;
    });
  const info = await fs.lstat(dir);
  if (!info.isDirectory() || info.isSymbolicLink())
    throw Error("Playlist folders must be local directories, not links.");
}

module.exports = function playlists(base, library) {
  const file = (name) => path.join(base, name, "Cadence.m3u8");
  async function read(name, listing = false) {
    const target = file(name);
    const info = await fs.lstat(target);
    if (!info.isFile() || info.isSymbolicLink()) {
      if (listing) return null;
      throw Error("Invalid playlist file.");
    }
    const data = await fs.readFile(target, "utf8");
    if (!data.startsWith(header)) {
      if (listing) return null;
      throw Error("Not a Cadence playlist.");
    }
    return new Set(data.slice(header.length).split(/\r?\n/).filter(Boolean));
  }
  async function run({ action, name, ids = [] }) {
    const index = new Map(Array.from(library, ([id, file]) => [file, id]));
    function describe(name, paths) {
      const ids = Array.from(paths, (file) => index.get(file)).filter(Boolean);
      return { name, ids, missing: paths.size - ids.length };
    }
    if (action === "list") {
      const lists = [describe(favourites, new Set())];
      try {
        await directory(base, false);
      } catch (e) {
        if (e.code === "ENOENT") return lists;
        throw e;
      }
      for (const entry of await fs.readdir(base, { withFileTypes: true })) {
        if (
          !entry.isDirectory() ||
          entry.isSymbolicLink() ||
          !valid(entry.name)
        )
          continue;
        try {
          const paths = await read(entry.name, true);
          if (!paths) continue;
          if (entry.name.toLowerCase() === favourites.toLowerCase())
            lists[0] = describe(favourites, paths);
          else lists.push(describe(entry.name, paths));
        } catch (e) {
          // Unrelated folders and files are not Cadence playlists.
          if (e.code !== "ENOENT") throw e;
        }
      }
      return lists;
    }
    if (!valid(name))
      throw Error("Use a valid Windows folder name (1–100 characters).");
    if (
      !["create", "add", "remove"].includes(action) ||
      !Array.isArray(ids) ||
      ids.some((id) => !library.has(id))
    )
      throw Error(
        "Invalid playlist change. Rescan your library and try again.",
      );
    if (
      name.toLowerCase() === favourites.toLowerCase() &&
      (action === "create" || name !== favourites)
    )
      throw Error("Favourites is reserved for liked songs.");
    const files = ids.map((id) => library.get(id));
    await directory(base, true);
    const dir = path.join(base, name);
    let created = false;
    if (action === "create" || name === favourites) {
      try {
        await fs.mkdir(dir);
        created = true;
      } catch (e) {
        if (e.code !== "EEXIST") throw e;
        if (action === "create")
          throw Error("That folder already exists. Choose a different name.");
      }
    }
    await directory(dir, false);
    let paths = new Set();
    if (!created) {
      try {
        paths = await read(name);
      } catch (e) {
        if (name !== favourites || e.code !== "ENOENT") throw e;
      }
    }
    for (const file of files) {
      if (action === "remove") paths.delete(file);
      else paths.add(file);
    }
    const temp = path.join(dir, randomUUID() + ".tmp");
    try {
      await fs.writeFile(
        temp,
        header + Array.from(paths, (p) => p + "\r\n").join(""),
        { flag: "wx" },
      );
      await fs.rename(temp, file(name));
    } catch (e) {
      await fs.unlink(temp).catch(() => {});
      if (created) await fs.rmdir(dir).catch(() => {});
      throw e;
    }
    return describe(name, paths);
  }
  // Serialize read-modify-write operations, including rapid likes.
  let pending = Promise.resolve();
  return (request) => {
    const result = pending.then(() => run(request));
    pending = result.catch(() => {});
    return result;
  };
};
