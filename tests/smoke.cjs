module.exports = async (win, library, app) => {
  const js = (code) => win.webContents.executeJavaScript(code);
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  try {
    for (let i = 0; i < 150 && !library.size; i++) await wait(200);
    await wait(1000);
    console.log(
      "LIBRARY",
      library.size,
      await js("document.body.innerText.slice(0,260)"),
    );
    for (const ext of ["mp3", "aac", "flac", "m4a", "wav", "ogg"]) {
      const id = [...library].find(([, file]) =>
        file.toLowerCase().endsWith("." + ext),
      )?.[0];
      if (!id) continue;
      console.log(
        ext,
        await js(
          `(async()=>{const a=new Audio('cadence://track/${id}');a.muted=true;try{await a.play();a.currentTime=1;await new Promise(r=>setTimeout(r,350));return [a.duration,a.currentTime]}catch(e){return [e.message,a.error?.message]}finally{a.pause()}})()`,
        ),
      );
    }
    await js(`document.querySelector('button[title="God"]').click()`);
    await wait(150);
    await js(`document.querySelector('.hero .primary').click()`);
    await wait(700);
    console.log(
      "GOD",
      await js(
        `[document.querySelector('h1').innerText,document.querySelector('.hero p').innerText,navigator.mediaSession.playbackState,document.querySelector('[role=alert]')?.textContent]`,
      ),
    );
    await js(`document.querySelector('button[title="God/Krishna"]').click()`);
    await wait(150);
    await js(`document.querySelector('.track .contents').click()`);
    await wait(500);
    await js(`document.querySelector('button[title="Queue"]').click()`);
    await wait(400);
    console.log(
      "KRISHNA",
      await js(
        `[document.querySelector('.hero p').innerText,document.querySelector('.queue').innerText.slice(0,120),navigator.mediaSession.playbackState]`,
      ),
    );
    const image = await win.webContents.capturePage();
    require("node:fs").writeFileSync(
      ".smoke/screen.png",
      image.resize({ width: 900 }).toPNG(),
    );
    app.quit();
  } catch (e) {
    console.error(e);
    app.exit(1);
  }
};
