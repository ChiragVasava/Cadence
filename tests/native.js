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
    click('[title="God"]');
    await wait(650);
    result.god = [
      JSON.parse(localStorage.session).ids.length,
      navigator.mediaSession.playbackState,
    ];
    click('[title="God/Krishna"]');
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
  } catch (e) {
    result.failure = String(e);
  }
  document.title = JSON.stringify(result);
})();
