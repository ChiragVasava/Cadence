export function inside(track, folder) {
  return (
    !folder || track.folder === folder || track.folder.startsWith(folder + "/")
  );
}
export function shuffle(ids) {
  const list = ids.slice();
  for (let i = list.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [list[i], list[j]] = [list[j], list[i]];
  }
  return list;
}
export function startQueue(ids, id, mix) {
  return mix ? [id, ...shuffle(ids.filter((key) => key !== id))] : ids;
}
export function moveNext(ids, current, id) {
  if (current === id) return ids;
  const rest = ids.filter((key) => key !== id);
  rest.splice(rest.indexOf(current) + 1, 0, id);
  return rest;
}
export function advance(ids, current, delta, repeat, automatic = false) {
  if (!ids.length) return null;
  if (automatic && repeat === 2) return current;
  const index = ids.indexOf(current) + delta;
  if (repeat === 1) return ids[(index + ids.length) % ids.length];
  return ids[index] ?? null;
}
