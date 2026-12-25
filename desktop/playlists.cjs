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

module.exports = function playlists(base, library, legacy = null) {
  const file = (root, name) => path.join(root, name, "Cadence.m3u8");
  async function read(root, name, listing = false) {
    const target = file(root, name);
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
  // Read old Music playlists without ever creating or updating files there.
  // A profile copy (even an empty one) takes precedence on subsequent loads.
  async function previous(name) {
    if (!legacy || legacy === base) return null;
    try {
      for (const dir of [legacy, path.join(legacy, name)]) {
        const info = await fs.lstat(dir);
        if (!info.isDirectory() || info.isSymbolicLink()) return null;
      }
      return await read(legacy, name, true);
    } catch (e) {
      if (["ENOENT", "EACCES", "EPERM"].includes(e.code)) return null;
      throw e;
    }
  }
  async function run({ action, name, ids = [] }) {
    const index = new Map(Array.from(library, ([id, file]) => [file, id]));
    function describe(name, paths) {
      const ids = Array.from(paths, (file) => index.get(file)).filter(Boolean);
      return { name, ids, missing: paths.size - ids.length };
    }
    if (action === "list") {
      const lists = new Map([[favourites, describe(favourites, new Set())]]);
      for (const root of new Set([legacy, base])) {
        if (!root) continue;
        let entries;
        try {
          const info = await fs.lstat(root);
          if (!info.isDirectory() || info.isSymbolicLink()) continue;
          entries = await fs.readdir(root, { withFileTypes: true });
        } catch (e) {
          if (
            e.code === "ENOENT" ||
            (root !== base && ["EACCES", "EPERM"].includes(e.code))
          )
            continue;
          throw e;
        }
        for (const entry of entries) {
          if (
            !entry.isDirectory() ||
            entry.isSymbolicLink() ||
            !valid(entry.name)
          )
            continue;
          try {
            const paths = await read(root, entry.name, true);
            if (!paths) continue;
            const label =
              entry.name.toLowerCase() === favourites.toLowerCase()
                ? favourites
                : entry.name;
            lists.set(label, describe(label, paths));
          } catch (e) {
            // Unrelated folders and files are not Cadence playlists.
            if (
              e.code !== "ENOENT" &&
              !(root !== base && ["EACCES", "EPERM"].includes(e.code))
            )
              throw e;
          }
        }
      }
      return [...lists.values()];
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
    let paths;
    try {
      await directory(dir, false);
      if (action === "create")
        throw Error("That folder already exists. Choose a different name.");
      paths = await read(base, name);
    } catch (e) {
      if (e.code !== "ENOENT") throw e;
      const old = await previous(name);
      if (action === "create" && old)
        throw Error("That playlist already exists. Choose a different name.");
      if (!old && action !== "create" && name !== favourites)
        throw Error("Playlist not found. Rescan your library and try again.");
      paths = old ?? new Set();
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
      await fs.rename(temp, file(base, name));
    } catch (e) {
      await fs.unlink(temp).catch(() => {});
      if (created) await fs.rmdir(dir).catch(() => {});
      if (["ENOENT", "EACCES", "EPERM"].includes(e.code))
        throw Error(
          "Cannot save the playlist. Check write access to " + base + ".",
        );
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
