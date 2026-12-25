import { useEffect, useMemo, useRef, useState } from "react";

export const favourites = "Favourites";

export function usePlaylists(tracks) {
  const [lists, setLists] = useState([{ name: favourites, ids: [] }]);
  const [selected, select] = useState(null);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState("");
  const timeout = useRef();
  useEffect(() => () => clearTimeout(timeout.current), []);
  const active = lists.find((l) => l.name === selected);
  const liked = useMemo(() => new Set(lists[0].ids), [lists]);
  const members = useMemo(() => new Set(active?.ids), [active]);
  // Apply responses in request order even when a rescan overlaps a save.
  const pending = useRef(Promise.resolve());
  function request(data) {
    const result = pending.current.then(() => window.desktop.playlists(data));
    pending.current = result.catch(() => {});
    return result;
  }
  useEffect(() => {
    let cancelled = false;
    request({ action: "list" })
      .then((rows) => {
        if (cancelled) return;
        setLists(rows);
        select((name) => (rows.some((l) => l.name === name) ? name : null));
        setError("");
      })
      .catch((e) => {
        if (!cancelled) setError(e.message);
      });
    return () => {
      cancelled = true;
    };
  }, [tracks]);
  async function change(action, name, ids) {
    setSaving(true);
    setError("");
    try {
      const updated = await request({ action, name, ids });
      if (ids.length) {
        clearTimeout(timeout.current);
        setNotice((action === "remove" ? "Removed from " : "Added to ") + name);
        timeout.current = setTimeout(() => setNotice(""), 2100);
      }
      setLists((old) =>
        old.some((l) => l.name === name)
          ? old.map((l) => (l.name === name ? updated : l))
          : [...old, updated],
      );
      return true;
    } catch (e) {
      setError(e.message);
      return false;
    } finally {
      setSaving(false);
    }
  }
  return {
    lists,
    active,
    select,
    liked,
    members,
    change,
    saving,
    notice,
    error,
    setError,
  };
}
