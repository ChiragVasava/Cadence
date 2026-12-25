const { contextBridge, ipcRenderer } = require("electron");
function listen(channel, fn) {
  const handler = (_, value) => fn(value);
  ipcRenderer.on(channel, handler);
  return () => ipcRenderer.removeListener(channel, handler);
}
contextBridge.exposeInMainWorld("desktop", {
  scan: () => ipcRenderer.send("scan"),
  playlists: (request) => ipcRenderer.invoke("playlists", request),
  window: (action) => ipcRenderer.send("window", action),
  library: (fn) => listen("library", fn),
  transport: (fn) => listen("transport", fn),
});
