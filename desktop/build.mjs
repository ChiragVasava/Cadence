import { build } from "esbuild-wasm";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import postcss from "postcss";
import tailwind from "tailwindcss";
await mkdir("dist", { recursive: true });
const css = await postcss([tailwind({ content: ["./src/**/*.jsx"] })]).process(
  await readFile("src/style.css", "utf8"),
  { from: "src/style.css" },
);
await writeFile("dist/style.css", css.css);
const html = await readFile("index.html", "utf8");
await writeFile(
  "dist/index.html",
  html
    .replace("</head>", '<link rel="stylesheet" href="./style.css"></head>')
    .replace('type="module" src="/src/main.jsx"', 'defer src="./app.js"'),
);
await build({
  entryPoints: ["src/main.jsx"],
  outfile: "dist/app.js",
  bundle: true,
  minify: true,
  platform: "browser",
  define: { "process.env.NODE_ENV": '"production"' },
});
