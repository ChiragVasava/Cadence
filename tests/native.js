(async () => {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const click = (selector) => document.querySelector(selector).click();
  const result = {};
  try {
    for (let i = 0; i < 200 && !document.querySelector('[title="God"]'); i++)
      await wait(150);
    const select = document.querySelector("#track-sort");
    select.value = "date_modified";
    select.dispatchEvent(new Event("change", { bubbles: true }));
    await wait(100);
    result.sort = JSON.parse(localStorage.trackSort);
    result.startedPaused = navigator.mediaSession.playbackState !== "playing";
    const session = () => JSON.parse(localStorage.session);
    const queueSnapshot = () => {
      const { current, ids, original } = session();
      return JSON.stringify({ current, ids, original });
    };
    const position = () =>
      Number(document.querySelector("[aria-label=Seek]").value);
    const initial = queueSnapshot();
    click('[title="God"]');
    await wait(200);
    result.browsePaused =
      queueSnapshot() === initial &&
      navigator.mediaSession.playbackState !== "playing";
    click(".hero .primary");
    await wait(650);
    result.god = [
      JSON.parse(localStorage.session).ids.length,
      navigator.mediaSession.playbackState,
    ];
    const playing = queueSnapshot();
    const elapsed = position();
    click("nav .tree button");
    await wait(200);
    result.browseAll =
      document.querySelector("h1").textContent === "All Songs" &&
      queueSnapshot() === playing;
    click('[title="God/Krishna"]');
    await wait(600);
    result.browsePlaying =
      document.querySelector("h1").textContent === "Krishna" &&
      queueSnapshot() === playing &&
      position() > elapsed &&
      navigator.mediaSession.playbackState === "playing";
    click(".track .contents");
    await wait(750);
    result.krishna = [
      JSON.parse(localStorage.session).ids.length,
      navigator.mediaSession.playbackState,
    ];
    window.chrome.webview.postMessage("test-hide");
    await wait(2200);
    result.hidden = [
      navigator.mediaSession.playbackState,
      document.querySelector("[aria-label=Seek]").value,
    ];
    window.chrome.webview.postMessage("test-show");
    await wait(350);
    result.traySkip = JSON.parse(localStorage.session).ids.indexOf(
      JSON.parse(localStorage.session).current,
    );
    click("[aria-label=Pause]");
    const response = await fetch("./scan", { method: "POST" });
    const rows = (await response.text())
      .trim()
      .split("\n")
      .map(JSON.parse)
      .at(-1).tracks;
    result.songs = rows.length;
    const dates = new Map(rows.map((t) => [t.id, t.date_modified]));
    const queue = JSON.parse(localStorage.session).ids.map((id) =>
      dates.get(id),
    );
    result.newestFirst = queue.every(
      (date, i) => i === 0 || queue[i - 1] >= date,
    );
    const search = document.querySelector('input[type="search"]');
    const setValue = Object.getOwnPropertyDescriptor(
      HTMLInputElement.prototype,
      "value",
    ).set;
    setValue.call(search, "cadence-no-match-" + Date.now());
    search.dispatchEvent(new Event("input", { bubbles: true }));
    await wait(100);
    result.search =
      !!document.querySelector(".empty") && !document.querySelector(".track");
    search.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Escape", bubbles: true }),
    );
    await wait(150);
    result.search =
      result.search && !search.value && !!document.querySelector(".track");
    const before = session();
    click('[aria-label="Queue"]');
    await wait(150);
    click('[aria-label="Move down"]');
    await wait(100);
    const next = before.ids.indexOf(before.current) + 1;
    result.reorder = session().ids[next] === before.ids[next + 1];
    click('[aria-label="Remove"]');
    await wait(100);
    result.remove =
      session().ids.length === before.ids.length - 1 &&
      !session().ids.includes(before.ids[next + 1]) &&
      session().current === before.current;
    click('[aria-label="Close queue"]');
    const item = document.querySelector(".track img");
    if (item) {
      item.click();
      await wait(600);
      const cover = document.querySelector("footer img");
      result.art = [
        item.naturalWidth,
        item.width,
        cover?.width,
        cover?.src === item.src,
      ];
      document.querySelector("[aria-label=Pause]")?.click();
    }
    async function until(check, label) {
      for (let i = 0; i < 80; i++) {
        if (check()) return;
        await wait(50);
      }
      throw Error(
        label +
          ": " +
          (document.querySelector("[role=alert]")?.textContent || "timed out"),
      );
    }
    const find = (selector) => document.querySelector(selector);
    const input = (selector, value) => {
      const field = find(selector);
      setValue.call(field, value);
      field.dispatchEvent(new Event("input", { bubbles: true }));
    };
    const name = "Smoke " + Date.now();
    const startId = session().current;
    if (find("footer .liked")) {
      click("footer .like");
      await until(() => !find("footer .liked"), "Reset like");
    }
    click("footer .like");
    await until(() => find("footer .liked"), "Like");
    click('[title="Open playlist: Favourites"]');
    await until(() => find(".track.current .liked"), "Favourites");
    click(".track.current .like");
    await until(
      () => !find(".track.current") && !find("footer .liked"),
      "Unlike",
    );
    result.favourites = session().current === startId;
    click("nav .new-list");
    await until(
      () => find('[aria-label="Playlist name"]'),
      "New playlist dialog",
    );
    input("dialog input", name);
    click("dialog [type=submit]");
    await until(() => find(".song-picker input"), "Create playlist");
    input("dialog input[type=text]", "God/Krishna");
    await wait(150);
    const picks = document.querySelectorAll(".song-picker input");
    picks[0].click();
    picks[1].click();
    await wait(100);
    click("dialog [type=submit]");
    await until(
      () => !find("dialog") && document.querySelectorAll(".track").length === 2,
      "Add selected",
    );
    click(".track .contents");
    await until(
      () =>
        session().ids.length === 2 &&
        navigator.mediaSession.playbackState === "playing",
      "Playlist playback",
    );
    const saved = (await window.desktop.playlists({ action: "list" })).find(
      (l) => l.name === name,
    );
    result.playlistPlayback =
      saved.ids.length === 2 &&
      saved.ids.every((id, i) => id === session().ids[i]) &&
      session().current === saved.ids[0];
    click('[aria-label="Pause"]');
    const playlistQueue = queueSnapshot();
    click('[aria-label="Remove from playlist"]');
    await until(
      () => document.querySelectorAll(".track").length === 1,
      "Remove song",
    );
    click('[title="God/Krishna"]');
    await wait(400);
    click('[aria-label="Add to playlist"]');
    const add = 'dialog [title="Add to ' + name + '"]';
    await until(() => find(add), "Playlist chooser");
    click(add);
    await until(() => !find("dialog"), "Save song");
    click('[title="Open playlist: ' + name + '"]');
    await until(
      () => document.querySelectorAll(".track").length === 2,
      "Reopen playlist",
    );
    result.playlistEdit =
      queueSnapshot() === playlistQueue &&
      navigator.mediaSession.playbackState !== "playing";
    find('[aria-label="Pause"]')?.click();
    for (const ext of ["mp3", "m4a", "aac", "flac", "wav", "ogg"]) {
      const song = rows.find((t) => t.ext === ext);
      if (!song) continue;
      for (const suffix of ["", "?decode=1"]) {
        const a = new Audio("./track/" + song.id + suffix);
        a.muted = true;
        try {
          await a.play();
          a.currentTime = 5;
          await wait(450);
          result[ext] = [suffix || "native", a.duration, a.currentTime];
          if (a.currentTime > 5) break;
        } catch (e) {
          result[ext] = e.message;
        } finally {
          a.pause();
        }
      }
    }
    if (
      !result.startedPaused ||
      !result.browsePaused ||
      !result.browseAll ||
      !result.browsePlaying ||
      result.god[0] <= result.krishna[0] ||
      !result.newestFirst ||
      !result.search ||
      !result.reorder ||
      !result.remove ||
      !result.favourites ||
      !result.playlistPlayback ||
      !result.playlistEdit ||
      result.traySkip !== 1 ||
      result.god[1] !== "playing" ||
      result.krishna[1] !== "playing" ||
      result.hidden[0] !== "playing" ||
      !(Number(result.hidden[1]) > 0)
    )
      throw Error("Desktop playback or controls check failed");
  } catch (e) {
    result.failure = String(e);
  }
  document.title = JSON.stringify(result);
})();
