import { useState, useEffect, useRef, useMemo } from "react";
import { advance, startQueue, moveNext, inside } from "./queue.mjs";
import { preference, sortedTracks } from "./sort.mjs";
import { usePlaylists } from "./usePlaylists";

function read() {
  try {
    return JSON.parse(localStorage.getItem("session")) || {};
  } catch {
    return {};
  }
}
const saved = read();
const audio = new Audio();
let desiredPlay = false,
  position = 0;
audio.preload = "metadata";
audio.volume = saved.volume ?? 0.75;
const rememberTime = () => {
  if (audio.readyState > 0)
    localStorage.setItem("time", String(audio.currentTime));
};
audio.onseeked = rememberTime;
let lastWrite = 0;
audio.ontimeupdate = () => {
  if (Date.now() - lastWrite > 3000) {
    lastWrite = Date.now();
    rememberTime();
  }
};
window.addEventListener("beforeunload", rememberTime);

export function usePlayer() {
  const [tracks, setTracks] = useState([]);
  const [sort, setSort] = useState(() => {
    try {
      const value = JSON.parse(localStorage.getItem("trackSort"));
      return preference(value?.key, value?.descending);
    } catch {
      return preference("title");
    }
  });
  useEffect(
    () => localStorage.setItem("trackSort", JSON.stringify(sort)),
    [sort],
  );
  const ordered = useMemo(() => sortedTracks(tracks, sort), [tracks, sort]);
  const playlists = usePlaylists(tracks);
  const [status, setStatus] = useState({ busy: true });
  const [folder, setFolder] = useState(saved.folder || "");
  const [ids, setIds] = useState([]);
  const [current, setCurrent] = useState(null);
  const [playing, setPlaying] = useState(false);
  const [volume, setVolume] = useState(audio.volume);
  const [mix, setMix] = useState(!!saved.mix);
  const [repeat, setRepeat] = useState(saved.repeat || 0);
  const [error, setError] = useState("");
  const original = useRef([]);
  const ready = useRef(false);
  const byId = useMemo(() => new Map(tracks.map((t) => [t.id, t])), [tracks]);
  const list = useMemo(
    () =>
      ordered.filter((t) =>
        playlists.active ? playlists.members.has(t.id) : inside(t, folder),
      ),
    [ordered, folder, playlists.active, playlists.members],
  );
  const song = byId.get(current);
  const queue = useMemo(
    () => ids.map((id) => byId.get(id)).filter(Boolean),
    [ids, byId],
  );
  const index = ids.indexOf(current);
  function resume() {
    desiredPlay = true;
    setError("");
    audio.play().catch((e) => {
      if (e.name !== "AbortError" && audio.src.endsWith("?decode=1"))
        setError("Cannot play this file. Try Next or rescan the library.");
    });
  }
  function load(id, play = true, time = 0) {
    desiredPlay = play;
    position = time;
    setCurrent(id);
    setError("");
    audio.pause();
    if (!id) {
      audio.removeAttribute("src");
      audio.load();
      return;
    }
    audio.src =
      (location.protocol === "http:" ? "./track/" : "cadence://track/") + id;
    audio.currentTime = time;
    localStorage.setItem("time", String(time));
    if (play) resume();
  }
  useEffect(() => {
    const unsubscribe = window.desktop.library(({ tracks, ...info }) => {
      setStatus(info);
      if (!tracks) return;
      setTracks(tracks);
      const valid = new Set(tracks.map((t) => t.id));
      if (!ready.current && (tracks.length || !info.busy)) {
        ready.current = true;
        const restored = (saved.ids || []).filter((id) => valid.has(id));
        original.current = (saved.original || restored).filter((id) =>
          valid.has(id),
        );
        setIds(restored);
        if (restored.includes(saved.current))
          load(saved.current, false, Number(localStorage.getItem("time")) || 0);
        else if (restored.length) load(restored[0], false);
      }
      if (!info.busy) {
        setFolder((f) => (tracks.some((t) => inside(t, f)) ? f : ""));
        setIds((old) => old.filter((id) => valid.has(id)));
        original.current = original.current.filter((id) => valid.has(id));
      }
    });
    window.desktop.scan();
    return unsubscribe;
  }, []);
  useEffect(() => {
    if (current && !byId.has(current) && !status.busy) load(ids[0], false);
  }, [byId, status.busy, current, ids]);
  useEffect(() => {
    audio.volume = volume;
    if (ready.current)
      localStorage.setItem(
        "session",
        JSON.stringify({
          ids,
          current,
          volume,
          folder,
          mix,
          repeat,
          original: original.current,
        }),
      );
  }, [ids, current, volume, folder, mix, repeat]);
  function start(rows, id) {
    if (!rows.length) return;
    const keys = rows.map((t) => t.id);
    original.current = keys;
    const order = startQueue(keys, id ?? keys[0], mix);
    if (mix && !id) {
      const random = Math.floor(Math.random() * order.length);
      [order[random], order[0]] = [order[0], order[random]];
    }
    setIds(order);
    load(id ?? order[0]);
  }
  function toggle() {
    if (!song) start(list);
    else if (audio.paused) resume();
    else audio.pause();
  }
  function step(delta, auto = false) {
    if (!song) return start(list);
    const id = advance(ids, current, delta, repeat, auto);
    if (id) load(id);
    else if (delta < 0) audio.currentTime = 0;
    else if (auto) {
      audio.currentTime = 0;
      audio.pause();
      rememberTime();
    }
  }
  function playNext(id) {
    if (!current) {
      start([byId.get(id)]);
      return;
    }
    setIds(moveNext(ids, current, id));
    original.current = moveNext(original.current, current, id);
  }
  function remove(id) {
    const rest = ids.filter((key) => key !== id);
    original.current = original.current.filter((key) => key !== id);
    setIds(rest);
    if (current === id) load(rest[index] || rest.at(-1), playing);
  }
  function move(i, d) {
    const order = ids.slice();
    if (i < 0 || i >= order.length || !order[i + d]) return;
    [order[i], order[i + d]] = [order[i + d], order[i]];
    setIds(order);
    if (!mix) original.current = order;
  }
  function shuffle() {
    if (!mix) {
      original.current = ids;
      if (current) setIds(startQueue(ids, current, true));
    } else setIds(original.current);
    setMix(!mix);
  }
  useEffect(() => {
    audio.onplay = () => setPlaying(true);
    audio.onpause = () => {
      setPlaying(false);
      rememberTime();
    };
    audio.onended = () => step(1, true);
    audio.onerror = () => {
      setPlaying(false);
      if (audio.src && !audio.src.endsWith("?decode=1")) {
        audio.src += "?decode=1";
        audio.currentTime = position;
        if (desiredPlay) resume();
      } else
        setError("Unable to decode or find this track. Try Next or rescan.");
    };
    const actions = {
      play: () => (song ? resume() : start(list)),
      pause: () => audio.pause(),
      nexttrack: () => step(1),
      previoustrack: () => step(-1),
      seekto: (e) => {
        audio.currentTime = e.seekTime;
      },
    };
    for (const [key, fn] of Object.entries(actions))
      navigator.mediaSession.setActionHandler(key, fn);
    return window.desktop.transport((cmd) =>
      cmd === "toggle" ? toggle() : step(cmd === "previous" ? -1 : 1),
    );
  });
  useEffect(() => {
    navigator.mediaSession.metadata = song
      ? new MediaMetadata({
          title: song.title,
          artist: song.artist,
          album: song.album,
        })
      : null;
  }, [song]);
  useEffect(() => {
    navigator.mediaSession.playbackState = playing
      ? "playing"
      : current
        ? "paused"
        : "none";
  }, [playing, current]);
  return {
    tracks,
    ordered,
    playlists,
    sort,
    setSort,
    list,
    folder,
    select: (f) => {
      playlists.select(null);
      setFolder(f);
      start(ordered.filter((t) => inside(t, f)));
    },
    status,
    rescan: () => {
      setStatus({ busy: true });
      window.desktop.scan();
    },
    audio,
    volume,
    setVolume,
    queue,
    index,
    song,
    playing,
    toggle,
    step,
    start,
    load,
    playNext,
    remove,
    move,
    mix,
    shuffle,
    repeat,
    cycle: () => setRepeat((repeat + 1) % 3),
    error,
  };
}
