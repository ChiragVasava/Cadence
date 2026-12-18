export const sortOptions = {
  date_modified: "Date Modified",
  date_created: "Date Added / Created",
  title: "Title",
  artist: "Artist",
  album: "Album",
  duration: "Duration",
};
const collator = new Intl.Collator(undefined, {
  numeric: true,
  sensitivity: "base",
});
export function preference(key, descending) {
  if (!Object.hasOwn(sortOptions, key)) key = "title";
  return {
    key,
    descending:
      typeof descending === "boolean" ? descending : key.startsWith("date_"),
  };
}
export function sortedTracks(rows, { key, descending }) {
  const numeric = key.startsWith("date_") || key === "duration";
  const direction = descending ? -1 : 1;
  return rows.slice().sort((a, b) => {
    const x = a[key],
      y = b[key];
    // Keep missing metadata at the end in either direction.
    const emptyX = x == null || x === "" || (key === "duration" && !x);
    const emptyY = y == null || y === "" || (key === "duration" && !y);
    if (emptyX !== emptyY) return emptyX ? 1 : -1;
    const order = emptyX ? 0 : numeric ? x - y : collator.compare(x, y);
    return (
      direction * order ||
      collator.compare(a.title, b.title) ||
      collator.compare(a.folder, b.folder) ||
      a.id.localeCompare(b.id)
    );
  });
}
