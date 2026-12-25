import React, { useRef, useState, useMemo, useEffect } from "react";
import { createRoot } from "react-dom/client";
import Virtual from "./Virtual";
import { Like, PlaylistNav, PlaylistDialog, matches } from "./Playlists";
import { favourites } from "./usePlaylists";
import {
  AudioLines,
  ArrowUp,
  ArrowDown,
  ChevronRight,
  Folder,
  FolderOpen,
  Library,
  RefreshCw,
  Search,
  Play,
  Pause,
  SkipBack,
  SkipForward,
  Shuffle,
  Repeat,
  Repeat1,
  ListMusic,
  ListPlus,
  Volume2,
  VolumeX,
  Clock3,
  Minus,
  Square,
  X,
  ChevronUp,
  ChevronDown,
  Music2,
  Power,
  Plus,
  MinusCircle,
} from "lucide-react";
import Landscape from "./Landscape";
import { usePlayer } from "./usePlayer";
import { sortOptions, preference } from "./sort.mjs";

const label = (f) => f.split("/").at(-1) || "All Songs";
const clock = (s) =>
  Number.isFinite(s)
    ? Math.floor(s / 60) + ":" + String(Math.floor(s % 60)).padStart(2, "0")
    : "–:––";
const number = (n) => n.toLocaleString("en-US");
function Button({ name, children, active, onClick, ...props }) {
  return (
    <button
      aria-label={name}
      title={name}
      className={"icon " + (active ? "active" : "")}
      onClick={onClick}
      {...props}
    >
      {children}
    </button>
  );
}
function Cover({ song }) {
  const [failed, setFailed] = useState(null);
  const cover = song?.cover;
  // A completed rescan replaces the row object and can repair a missing JPEG.
  if (cover && song !== failed)
    return (
      <img
        key={cover}
        className="cover"
        width="40"
        height="40"
        alt=""
        loading="lazy"
        decoding="async"
        src={
          (location.protocol === "http:" ? "./cover/" : "cadence://cover/") +
          cover
        }
        onError={() => setFailed(song)}
      />
    );
  const hue = song ? parseInt(song.id.slice(0, 4), 16) % 360 : 15;
  return (
    <div className="cover" style={{ "--h": hue }}>
      <Music2 size={18} />
    </div>
  );
}
function SortToolbar({ sort, setSort }) {
  const { key, descending } = sort;
  const direction = descending ? "Descending" : "Ascending";
  const hint = key.startsWith("date_")
    ? descending
      ? "Newest first"
      : "Oldest first"
    : key === "duration"
      ? descending
        ? "Longest first"
        : "Shortest first"
      : descending
        ? "Z–A"
        : "A–Z";
  return (
    <div className="sort-toolbar">
      <label htmlFor="track-sort">Sort By</label>
      <div className="sort-field">
        <select
          id="track-sort"
          value={key}
          onChange={(e) => setSort(preference(e.target.value))}
        >
          {Object.entries(sortOptions).map(([value, name]) => (
            <option key={value} value={value}>
              {name}
            </option>
          ))}
        </select>
        <ChevronDown size={15} aria-hidden="true" />
      </div>
      <Button
        name={direction + " · " + hint + " — reverse order"}
        onClick={() => setSort(preference(key, !descending))}
      >
        {descending ? <ArrowDown /> : <ArrowUp />}
      </Button>
    </div>
  );
}
function Tree({ p, select, openPlaylist, create }) {
  const [closed, collapse] = useState({});
  const root = useMemo(() => {
    const tree = { children: new Map() };
    for (const t of p.tracks) {
      let branch = tree,
        path = "";
      for (const name of t.folder.split("/").filter(Boolean)) {
        path = path ? path + "/" + name : name;
        if (!branch.children.has(name))
          branch.children.set(name, { children: new Map(), path, count: 0 });
        branch = branch.children.get(name);
        branch.count++;
      }
    }
    return tree;
  }, [p.tracks]);
  function nodes(tree, depth = 0) {
    const priority = ["English", "Hindi", "Gujarati", "God"];
    const rank = (name) =>
      priority.includes(name) ? priority.indexOf(name) : 5;
    return [...tree.children]
      .sort(([a], [b]) => rank(a) - rank(b) || a.localeCompare(b))
      .map(([name, node]) => {
        const f = node.path,
          selected = !p.playlists.active && p.folder === f,
          expanded = !closed[f];
        return (
          <React.Fragment key={f}>
            <div
              style={{ paddingLeft: depth * 18 }}
              className={"tree " + (selected ? "selected" : "")}
            >
              <button
                onClick={() => select(f)}
                title={f}
                className="flex flex-1 min-w-0 items-center gap-3"
              >
                {selected ? <FolderOpen /> : <Folder />}
                <span className="truncate">{name}</span>
                <small>{node.count}</small>
              </button>
              {!!node.children.size && (
                <Button
                  name={(expanded ? "Collapse " : "Expand ") + name}
                  aria-expanded={expanded}
                  onClick={() => collapse({ ...closed, [f]: expanded })}
                >
                  <ChevronRight
                    style={{ transform: expanded ? "rotate(90deg)" : "" }}
                  />
                </Button>
              )}
            </div>
            {expanded && nodes(node, depth + 1)}
          </React.Fragment>
        );
      });
  }
  return (
    <aside className="flex flex-col min-h-0">
      <nav className="flex-1 overflow-auto">
        <h3>Library</h3>
        <div
          className={
            "tree " + (!p.folder && !p.playlists.active ? "selected" : "")
          }
        >
          <button
            className="flex flex-1 items-center gap-3"
            onClick={() => select("")}
          >
            <Library />
            All Songs<small>{number(p.tracks.length)}</small>
          </button>
        </div>
        <PlaylistNav
          playlists={p.playlists}
          open={openPlaylist}
          create={create}
        />
        <h3>Music folders</h3>
        {nodes(root)}
      </nav>
      {!!p.status.skipped?.length && (
        <small
          className="px-3 pb-3 text-zinc-400 cursor-help"
          title={p.status.skipped.join("\n")}
        >
          {p.status.skipped.length} non-audio files skipped
        </small>
      )}
      <div className="tools">
        <button disabled={p.status.busy} onClick={p.rescan}>
          <RefreshCw
            size={16}
            className={p.status.busy ? "animate-spin" : ""}
          />
          {p.status.busy
            ? "Scanning " + (p.status.count || "") + "…"
            : "Rescan Library"}
        </button>
        <Button
          name="Quit Cadence"
          onClick={() => window.desktop.window("quit")}
        >
          <Power />
        </Button>
      </div>
    </aside>
  );
}

function Queue({ p, close }) {
  const upcoming = p.queue.slice(p.index + 1);
  function row(t, i) {
    const pos = i + p.index + 1;
    return (
      <div className="qrow">
        <button className="info" onClick={() => p.load(t.id)} title={t.title}>
          <b>{t.title}</b>
          <small>{t.artist || label(t.folder)}</small>
        </button>
        <Button name="Move up" disabled={!i} onClick={() => p.move(pos, -1)}>
          <ChevronUp />
        </Button>
        <Button
          name="Move down"
          disabled={i === upcoming.length - 1}
          onClick={() => p.move(pos, 1)}
        >
          <ChevronDown />
        </Button>
        <Button name="Remove" onClick={() => p.remove(t.id)}>
          <X />
        </Button>
      </div>
    );
  }
  return (
    <section className="queue flex flex-col">
      <div className="flex items-center justify-between">
        <h2>Queue</h2>
        <Button name="Close queue" onClick={close}>
          <X />
        </Button>
      </div>
      <h3>Now playing</h3>
      {p.song ? (
        <div className="qrow active">
          <Cover song={p.song} />
          <div className="info">
            <b>{p.song.title}</b>
            <small>{p.song.artist || label(p.song.folder)}</small>
          </div>
          <Button
            name="Remove current track"
            onClick={() => p.remove(p.song.id)}
          >
            <X />
          </Button>
        </div>
      ) : (
        <p>Select a song to begin.</p>
      )}
      <h3>Up next · {upcoming.length}</h3>
      {!upcoming.length && <p>No upcoming tracks.</p>}
      <Virtual items={upcoming} height={58} render={row} reset={p.song?.id} />
    </section>
  );
}

function Slider({ value, max = 1, name, change }) {
  return (
    <input
      aria-label={name}
      type="range"
      min="0"
      max={max || 1}
      value={Math.min(value, max || 1)}
      step="0.01"
      disabled={!max}
      style={{ "--progress": (100 * value) / (max || 1) + "%" }}
      onChange={(e) => change(Number(e.target.value))}
    />
  );
}
function Timeline({ audio, song }) {
  const [, tick] = useState(0);
  useEffect(() => {
    const update = () => tick((i) => i + 1);
    const events = [
      "timeupdate",
      "loadedmetadata",
      "durationchange",
      "emptied",
    ];
    events.forEach((e) => audio.addEventListener(e, update));
    return () => events.forEach((e) => audio.removeEventListener(e, update));
  }, [audio]);
  const total = Number.isFinite(audio.duration)
    ? audio.duration
    : song?.duration || 0;
  return (
    <div className="timeline">
      <span>{clock(audio.currentTime)}</span>
      <Slider
        name="Seek"
        value={audio.currentTime}
        max={total}
        change={(t) => (audio.currentTime = t)}
      />
      <span>{clock(total)}</span>
    </div>
  );
}
function Player({ p, open, toggleQueue }) {
  const vol = useRef(0.75);
  return (
    <footer>
      <div className="flex items-center min-w-0 gap-3">
        <Cover song={p.song} />
        <div className="info">
          <b title={p.song?.title}>{p.song?.title || "Nothing playing"}</b>
          <small>
            {p.song
              ? p.song.artist || label(p.song.folder)
              : "Choose a song or Play all"}
          </small>
        </div>
        {p.song && <Like song={p.song} playlists={p.playlists} />}
      </div>
      <div>
        <div className="controls">
          <Button
            active={p.mix}
            name="Shuffle"
            aria-pressed={p.mix}
            onClick={p.shuffle}
          >
            <Shuffle />
          </Button>
          <Button name="Previous" onClick={() => p.step(-1)}>
            <SkipBack fill="currentColor" />
          </Button>
          <button
            className="primary round"
            aria-label={p.playing ? "Pause" : "Play"}
            onClick={p.toggle}
          >
            {p.playing ? (
              <Pause fill="currentColor" />
            ) : (
              <Play fill="currentColor" />
            )}
          </button>
          <Button name="Next" onClick={() => p.step(1)}>
            <SkipForward fill="currentColor" />
          </Button>
          <Button
            active={p.repeat !== 0}
            name={"Repeat: " + ["off", "all", "one"][p.repeat]}
            onClick={p.cycle}
          >
            {p.repeat === 2 ? <Repeat1 /> : <Repeat />}
          </Button>
        </div>
        <Timeline audio={p.audio} song={p.song} />
      </div>
      <div className="flex items-center justify-end gap-2">
        <Button active={open} name="Queue" onClick={toggleQueue}>
          <ListMusic />
        </Button>
        <Button
          name={p.volume ? "Mute" : "Unmute"}
          onClick={() => {
            if (p.volume) vol.current = p.volume;
            p.setVolume(p.volume ? 0 : vol.current);
          }}
        >
          {p.volume ? <Volume2 /> : <VolumeX />}
        </Button>
        <Slider name="Volume" value={p.volume} change={p.setVolume} />
      </div>
    </footer>
  );
}
function App() {
  const p = usePlayer();
  const { active, change, saving, error, setError } = p.playlists;
  const title = active?.name ?? label(p.folder);
  const [dialog, setDialog] = useState(null);
  useEffect(() => {
    if (dialog?.mode === "pick" && !active) setDialog(null);
  }, [active, dialog]);
  function show(data) {
    setError("");
    setDialog(data);
  }
  function openPlaylist(name) {
    setQuery("");
    setOpen(false);
    p.playlists.select(name);
  }
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const search = useRef(null);
  const results = useMemo(() => {
    const q = query.toLowerCase().trim();
    return q ? p.list.filter((t) => matches(t, q)) : p.list;
  }, [p.list, query]);
  const minutes = Math.floor(p.list.reduce((n, t) => n + t.duration, 0) / 60);
  useEffect(() => {
    function key(e) {
      if (dialog) return;
      if (e.ctrlKey && e.key === "f") {
        e.preventDefault();
        search.current.focus();
      }
      if (e.key === "Escape") {
        setOpen(false);
        setQuery("");
      }
      if (
        e.code === "Space" &&
        !e.repeat &&
        !e.target.closest("input,button,select")
      ) {
        e.preventDefault();
        p.toggle();
      }
    }
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  });
  function row(t, i) {
    const current = p.song?.id === t.id;
    return (
      <div className={"columns track " + (current ? "current" : "")}>
        <button
          className="contents"
          onClick={() => p.start(p.list, t.id)}
          title={[t.title, t.artist, t.album, t.folder]
            .filter(Boolean)
            .join(" · ")}
        >
          <span className="num">
            {current ? <AudioLines size={17} /> : i + 1}
          </span>
          <span className="flex gap-3 items-center min-w-0">
            <Cover song={t} />
            <b className="truncate">{t.title}</b>
          </span>
          <span className="truncate">{t.artist || "Unknown artist"}</span>
          <span className="badge truncate">
            {label(t.folder) === "All Songs" ? "Music" : label(t.folder)}
          </span>
          <span className="duration">
            {t.duration ? clock(t.duration) : "–:––"}
          </span>
        </button>
        <div className="flex items-center justify-end">
          <Like song={t} playlists={p.playlists} />
          <Button
            name="Add to playlist"
            onClick={() => show({ mode: "choose", song: t })}
          >
            <Plus />
          </Button>
          {active && active.name !== favourites && (
            <Button
              name="Remove from playlist"
              disabled={saving}
              onClick={() => change("remove", active.name, [t.id])}
            >
              <MinusCircle />
            </Button>
          )}
          <Button
            name="Play next"
            disabled={current}
            onClick={() => {
              p.playNext(t.id);
              setOpen(true);
            }}
          >
            <ListPlus />
          </Button>
        </div>
      </div>
    );
  }
  return (
    <>
      <header>
        <div className="brand">
          <AudioLines />
          Cadence
        </div>
        <div className="search">
          <Search size={17} />
          <input
            type="search"
            ref={search}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={"Search in " + title}
            aria-label="Search songs"
          />
          {!query && <kbd>Ctrl F</kbd>}
        </div>
        <SortToolbar sort={p.sort} setSort={p.setSort} />
        <div className="windows">
          <Button
            name="Minimize to tray"
            onClick={() => window.desktop.window("hide")}
          >
            <Minus />
          </Button>
          <Button
            name="Maximize or restore"
            onClick={() => window.desktop.window("maximize")}
          >
            <Square />
          </Button>
          <Button
            name="Close to tray"
            onClick={() => window.desktop.window("hide")}
          >
            <X />
          </Button>
        </div>
      </header>
      <Tree
        p={p}
        openPlaylist={openPlaylist}
        create={() => show({ mode: "new" })}
        select={(f) => {
          setQuery("");
          p.select(f);
        }}
      />
      <main
        className={
          "flex flex-col min-w-0 min-h-0 relative" +
          (active && active.name !== favourites ? " custom-list" : "")
        }
      >
        <section className="hero">
          <Landscape />
          <div className="relative">
            <h1 className="truncate" title={title}>
              {title}
            </h1>
            <p>
              {number(p.list.length)} {p.list.length === 1 ? "song" : "songs"}{" "}
              <span>•</span> {Math.floor(minutes / 60)} hr {minutes % 60} min
              {!!active?.missing && <> · {active.missing} unavailable</>}
            </p>
            <div className="flex gap-3">
              <button
                className="primary"
                disabled={!p.list.length}
                onClick={() => p.start(p.list)}
              >
                <Play size={16} fill="currentColor" />
                Play all
              </button>
              {active && (
                <button
                  className="primary add-songs"
                  onClick={() => show({ mode: "pick" })}
                >
                  <Plus size={16} />
                  Add songs
                </button>
              )}
            </div>
          </div>
        </section>
        {(p.error || p.status.error || (!dialog && error)) && (
          <div role="alert">{error || p.error || p.status.error}</div>
        )}
        <div className="columns headings">
          <span>#</span>
          <span>Title</span>
          <span>Artist</span>
          <span>Folder</span>
          <Clock3 size={15} />
          <span />
        </div>
        {!results.length && (
          <div className="empty">
            {p.status.busy
              ? "Indexing your music…"
              : query
                ? "No matching songs."
                : active
                  ? active.name === favourites
                    ? "Click the heart beside a song to save it here."
                    : "Choose Add songs to fill this playlist."
                  : "No audio found in your Music folder."}
          </div>
        )}
        <Virtual
          items={results}
          height={56}
          render={row}
          reset={[
            active?.name,
            p.folder,
            query,
            p.sort.key,
            p.sort.descending,
          ].join("|")}
        />
        {open && <Queue p={p} close={() => setOpen(false)} />}
      </main>
      <Player p={p} open={open} toggleQueue={() => setOpen(!open)} />
      {p.playlists.notice && (
        <div className="playlist-notice truncate" role="status">
          {p.playlists.notice}
        </div>
      )}
      {dialog && (dialog.mode !== "pick" || active) && (
        <PlaylistDialog
          key={dialog.mode}
          p={p}
          dialog={dialog}
          show={show}
          open={openPlaylist}
          close={() => show(null)}
        />
      )}
    </>
  );
}
createRoot(document.getElementById("root")).render(<App />);
