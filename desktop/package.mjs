import { packager } from "@electron/packager";
await packager({
  dir: ".",
  name: "Cadence",
  platform: "win32",
  arch: "x64",
  out: "release",
  overwrite: true,
  asar: false,
  icon: "desktop/icon.ico",
  ignore: [
    /^\/(runtime|src|tests|release|\.smoke|\.git|\.vscode)(\/|$)/,
    /^\/((Quit )?Cadence\.lnk|README.md|index.html|desktop\/(package.mjs|build.mjs|.*\.ps1|bridge.js|server.cjs))$/,
  ],
});
