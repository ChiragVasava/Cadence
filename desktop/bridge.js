let receive;
window.desktop = {
  async playlists(request) {
    const response = await fetch("./playlists", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(request),
    });
    if (response.status === 413) throw Error("Select fewer songs at a time.");
    const data = await response.json();
    if (!response.ok) throw Error(data.error);
    return data;
  },
  library(fn) {
    receive = fn;
    return () => {
      receive = null;
    };
  },
  transport(fn) {
    const handler = (e) => fn(e.data);
    window.chrome?.webview?.addEventListener("message", handler);
    return () =>
      window.chrome?.webview?.removeEventListener("message", handler);
  },
  window(action) {
    window.chrome?.webview?.postMessage(action);
  },
  async scan() {
    try {
      const response = await fetch("./scan", { method: "POST" });
      if (!response.ok) throw new Error("Library busy. Rescan in a moment.");
      let buffer = "";
      for await (const chunk of response.body.pipeThrough(
        new TextDecoderStream(),
      )) {
        const lines = (buffer + chunk).split("\n");
        buffer = lines.pop();
        for (const line of lines) receive?.(JSON.parse(line));
      }
    } catch (e) {
      receive?.({ busy: false, error: e.message });
    }
  },
};
document.documentElement.classList.add("native-frame");
