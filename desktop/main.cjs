const {
  app,
  BrowserWindow,
  ipcMain,
  protocol,
  Tray,
  Menu,
  nativeImage,
} = require("electron");
const path = require("node:path");
const smoke = !app.isPackaged && process.argv.includes("--smoke");
if (smoke) app.setPath("userData", path.resolve(".smoke"));
protocol.registerSchemesAsPrivileged([
  {
    scheme: "cadence",
    privileges: {
      standard: true,
      secure: true,
      stream: true,
      supportFetchAPI: true,
    },
  },
]);
let win,
  tray,
  quitting = false,
  worker;
const { scan, audio, library, playlists } = require("./backend.cjs")(
  path.join(app.getPath("home"), "Music"),
  path.join(app.getPath("userData"), "library.sqlite"),
  (data) => win.webContents.send("library", data),
  smoke ? path.resolve(".smoke", "Playlists") : undefined,
);
function show() {
  if (!win) return;
  if (win.isMinimized()) win.restore();
  win.show();
  win.focus();
}
if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on("second-instance", show);
  app.on("before-quit", () => {
    quitting = true;
  });
  app.whenReady().then(async () => {
    app.setAppUserModelId("local.cadence.player");
    protocol.handle("cadence", audio);
    const icon = nativeImage.createFromPath(path.join(__dirname, "icon.png"));
    win = new BrowserWindow({
      width: 1230,
      height: 800,
      minWidth: 890,
      minHeight: 600,
      backgroundColor: "#111215",
      frame: false,
      icon,
      show: !smoke,
      webPreferences: {
        preload: path.join(__dirname, "preload.cjs"),
        sandbox: true,
        contextIsolation: true,
        nodeIntegration: false,
        autoplayPolicy: "no-user-gesture-required",
      },
    });
    win.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
    win.webContents.on("will-navigate", (e) => e.preventDefault());
    win.on("close", (e) => {
      if (!quitting) {
        e.preventDefault();
        win.hide();
      }
    });
    win.on("minimize", () => win.hide());
    win.on("session-end", () => {
      quitting = true;
    });
    tray = new Tray(icon.resize({ width: 32, height: 32 }));
    tray.setToolTip("Cadence");
    tray.on("click", show);
    const action = (command) => () =>
      win.webContents.send("transport", command);
    tray.setContextMenu(
      Menu.buildFromTemplate([
        { label: "Open Cadence", click: show },
        { type: "separator" },
        { label: "Previous", click: action("previous") },
        { label: "Play / Pause", click: action("toggle") },
        { label: "Next", click: action("next") },
        { type: "separator" },
        { label: "Quit Cadence", click: () => app.quit() },
      ]),
    );
    ipcMain.on("scan", scan);
    ipcMain.handle("playlists", (_, request) => playlists(request));
    ipcMain.on("window", (_, command) => {
      if (command === "hide") win.hide();
      if (command === "maximize")
        win.isMaximized() ? win.unmaximize() : win.maximize();
      if (command === "quit") app.quit();
    });
    if (smoke) win.webContents.setAudioMuted(true);
    await win.loadFile(path.join(__dirname, "../dist/index.html"));
    if (smoke) require("../tests/smoke.cjs")(win, library, app);
  });
}
