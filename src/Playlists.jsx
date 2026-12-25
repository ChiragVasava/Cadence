import React, { useEffect, useRef, useState, useMemo } from "react";
import { Heart, Plus, ListMusic, Check, X } from "lucide-react";
import { favourites } from "./usePlaylists";
import Virtual from "./Virtual";

export function Like({ playlists, song }) {
  const liked = playlists.liked.has(song.id);
  const title = liked ? "Remove from Favourites" : "Add to Favourites";
  return (
    <button
      className={"icon like" + (liked ? " liked" : "")}
      title={title}
      aria-label={title}
      aria-pressed={liked}
      disabled={playlists.saving}
      onClick={() =>
        playlists.change(liked ? "remove" : "add", favourites, [song.id])
      }
    >
      <Heart fill={liked ? "currentColor" : "none"} />
    </button>
  );
}

export function PlaylistNav({ playlists, open, create }) {
  return (
    <>
      <h3>Playlists</h3>
      <div className="tree">
        <button className="playlist-link new-list" onClick={create}>
          <Plus />
          New playlist
        </button>
      </div>
      {playlists.lists.map(({ name, ids }) => (
        <div
          key={name}
          className={
            "tree" + (playlists.active?.name === name ? " selected" : "")
          }
        >
          <button
            className="playlist-link"
            title={"Open playlist: " + name}
            onClick={() => open(name)}
          >
            {name === favourites ? (
              <Heart fill="currentColor" className="liked" />
            ) : (
              <ListMusic />
            )}
            <span className="truncate">{name}</span>
            <small>{ids.length}</small>
          </button>
        </div>
      ))}
    </>
  );
}

export function matches(t, query) {
  return (
    !query ||
    [t.title, t.artist, t.album, t.folder].some((s) =>
      s.toLowerCase().includes(query),
    )
  );
}

export function PlaylistDialog({ p, dialog, close, open, show }) {
  const { active, lists, change, error, setError, saving, members } =
    p.playlists;
  const { mode, song } = dialog;
  const modal = useRef(null);
  const [text, setText] = useState("");
  const [checked, setChecked] = useState(new Set());
  const query = text.trim().toLowerCase();
  const available = useMemo(
    () =>
      mode === "pick"
        ? p.ordered.filter((t) => !members.has(t.id) && matches(t, query))
        : [],
    [p.ordered, members, query, mode],
  );
  useEffect(() => {
    const el = modal.current;
    el.showModal();
    el.querySelector('input[type="text"]')?.focus();
    return () => el.close();
  }, []);
  async function submit(e) {
    e.preventDefault();
    if (saving) return;
    if (mode === "new") {
      const name = text.trim();
      if (!name || !(await change("create", name, song ? [song.id] : [])))
        return;
      if (song) return close();
      open(name);
      show({ mode: "pick" });
    } else if (
      mode === "pick" &&
      checked.size &&
      (await change("add", active.name, [...checked]))
    )
      close();
  }
  const title =
    mode === "new"
      ? "New playlist"
      : mode === "pick"
        ? "Add songs"
        : "Add to playlist";
  return (
    <dialog
      ref={modal}
      aria-labelledby="dialog-title"
      onCancel={(e) => {
        e.preventDefault();
        if (!saving) close();
      }}
    >
      <form onSubmit={submit}>
        <div className="flex items-center justify-between">
          <h2 id="dialog-title">{title}</h2>
          <button
            type="button"
            className="icon"
            aria-label="Close dialog"
            disabled={saving}
            onClick={close}
          >
            <X />
          </button>
        </div>
        {song && (
          <p className="truncate">
            {song.title} · {song.artist || song.folder}
          </p>
        )}
        {mode === "choose" ? (
          <>
            <button
              type="button"
              className="playlist-link new-list"
              onClick={() => show({ mode: "new", song })}
            >
              <Plus />
              New playlist
            </button>
            <div className="overflow-auto">
              {lists.map(({ name, ids }) => {
                const added = ids.includes(song.id);
                return (
                  <button
                    key={name}
                    type="button"
                    className="playlist-link"
                    disabled={saving}
                    title={(added ? "Remove from " : "Add to ") + name}
                    onClick={async () => {
                      if (
                        await change(added ? "remove" : "add", name, [song.id])
                      )
                        close();
                    }}
                  >
                    {name === favourites ? <Heart /> : <ListMusic />}
                    <span className="truncate">{name}</span>
                    {added && (
                      <Check className="ml-auto liked" aria-label="Added" />
                    )}
                  </button>
                );
              })}
            </div>
          </>
        ) : (
          <>
            {mode === "new" ? (
              <p>
                Creates a folder in Cadence’s local app data. Your original
                songs stay where they are.
              </p>
            ) : (
              <p className="truncate">From All Songs to {active.name}</p>
            )}
            <input
              type="text"
              aria-label={mode === "new" ? "Playlist name" : "Find songs"}
              placeholder={
                mode === "new"
                  ? "Playlist name"
                  : "Search title, artist, album or folder"
              }
              maxLength={mode === "new" ? 100 : undefined}
              value={text}
              onChange={(e) => {
                setText(e.target.value);
                setError("");
              }}
            />
            {mode === "pick" && (
              <div className="song-picker">
                {!available.length ? (
                  <p className="empty">
                    {query
                      ? "No matching songs to add."
                      : "No more songs to add."}
                  </p>
                ) : (
                  <Virtual
                    items={available}
                    height={54}
                    reset={query}
                    render={(t) => (
                      <label className="qrow cursor-pointer">
                        <input
                          type="checkbox"
                          checked={checked.has(t.id)}
                          onChange={() => {
                            const next = new Set(checked);
                            if (!next.delete(t.id)) next.add(t.id);
                            setChecked(next);
                          }}
                        />
                        <span className="info">
                          <b>{t.title}</b>
                          <small>
                            {[t.artist, t.folder].filter(Boolean).join(" · ") ||
                              "Music"}
                          </small>
                        </span>
                      </label>
                    )}
                  />
                )}
              </div>
            )}
            <div className="flex items-center justify-end gap-5">
              <button type="button" disabled={saving} onClick={close}>
                {mode === "new" ? "Cancel" : "Close"}
              </button>
              <button
                type="submit"
                className="primary"
                disabled={
                  saving || (mode === "new" ? !text.trim() : !checked.size)
                }
              >
                {mode === "new"
                  ? "Create playlist"
                  : "Add selected (" + checked.size + ")"}
              </button>
            </div>
          </>
        )}
        {error && <div role="alert">{error}</div>}
      </form>
    </dialog>
  );
}
