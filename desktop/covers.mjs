import { createHash, randomUUID } from "node:crypto";
import { mkdir, readdir, rename, unlink } from "node:fs/promises";
import path from "node:path";

const thumbnail = /^[a-f0-9]{64}\.jpg$/;
export async function openCovers(dbPath) {
  const dir = path.join(path.dirname(dbPath), "cover-cache");
  await mkdir(dir, { recursive: true });
  const names = new Set(
    (await readdir(dir)).filter((name) => thumbnail.test(name)),
  );
  let sharp;
  let written = 0;
  return {
    has: (file) =>
      !file || (path.dirname(file) === dir && names.has(path.basename(file))),
    get written() {
      return written;
    },
    async save(pictures) {
      const picture =
        pictures?.find((p) => /front/i.test(p.type)) ?? pictures?.[0];
      if (!picture?.data?.length) return null;
      const name =
        createHash("sha256").update(picture.data).digest("hex") + ".jpg";
      const file = path.join(dir, name);
      if (names.has(name)) return file;
      // Load libvips only on a cache miss, and process one cover at a time.
      if (!sharp) {
        sharp = (await import("sharp")).default;
        sharp.cache(false);
        sharp.concurrency(1);
      }
      const temp = file + "." + randomUUID() + ".tmp";
      try {
        await sharp(picture.data, {
          limitInputPixels: 40000000,
          failOn: "error",
        })
          .rotate()
          .resize(120, 120, { fit: "cover" })
          .flatten({ background: "#202024" })
          .jpeg({ quality: 82 })
          .toFile(temp);
        await rename(temp, file);
        names.add(name);
        written++;
        return file;
      } catch (error) {
        await unlink(temp).catch(() => {});
        if (
          error.code ||
          /unable to open|write error|permission denied/i.test(error.message)
        )
          throw error;
        // A malformed embedded picture should not break playback or be retried on every start.
        return null;
      }
    },
    async prune(rows) {
      const used = new Set(
        rows
          .filter((t) => t.cover_path)
          .map((t) => path.basename(t.cover_path)),
      );
      for (const name of names)
        if (!used.has(name)) await unlink(path.join(dir, name)).catch(() => {});
    },
  };
}
