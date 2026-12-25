# Cadence — offline folder music player

**Double-click [Cadence.lnk](./Cadence.lnk) in File Explorer.** Keep the project together. After moving or renaming the folder, run `npm.cmd run shortcut` from the new location to repair both shortcuts. Windows builds also repair them automatically. This PC already has Node 24 and Microsoft Edge WebView2.

**Can't find the player?** Double-click Cadence again to restore its existing window. To stop playback and exit even when hidden, double-click [Quit Cadence.lnk](<./Quit Cadence.lnk>). Closing or minimizing sends Cadence to the notification area and keeps music playing. The Windows host runs under PowerShell and Node.js; do not end unrelated processes in Task Manager.

## Using the player

- Click the **heart** beside a song or in the player to toggle **Favourites**. Open Favourites in the sidebar to see your liked songs.
- Choose **New playlist**, enter a folder name, then search All Songs and tick one or more tracks. Click **Add selected** to save them. You can also click **+** on any song to add it to a playlist. A check mark means it is already included; click that playlist to remove it.
- Open a playlist and click a track or **Play all** to play just those songs in the displayed sort order. Use **Add songs** to add more, or **−** to remove a reference. Editing a playlist leaves the current queue and original songs alone.
- The Windows player saves playlists in `%LOCALAPPDATA%\Cadence\Playlists\<name>\Cadence.m3u8` using absolute paths, not audio copies. Paste `%LOCALAPPDATA%\Cadence\Playlists` into File Explorer to find them. Favourites is created on the first like. The Electron version uses its own profile. Cadence reads its older playlists under Music and saves edits in the profile, leaving Music untouched. Standalone playlists are not imported or overwritten. If an original moves, its reference is unavailable until it returns to its original path and you rescan.

- **Sort By** next to search chooses Date Modified, Date Added / Created, Title, Artist, Album or Duration. Dates start newest first and use Windows last-write and creation times, not the date of import. Click the arrow to reverse. Missing tags sort last. The preference survives restarts. Sorting does not interrupt playback or undo queue edits; clicking a track or Play all builds the queue in the chosen order unless Shuffle is on.
- Embedded artwork stays offline. On the first updated launch, cached songs appear while the scanner backfills timestamps and artwork. Unchanged files, including songs without covers, skip metadata extraction on later scans. The app shares identical 120 × 120 JPEGs under the profile's cover-cache directory and recreates missing thumbnails on rescan. No original audio files are changed.

- Opening a folder, playlist or **All Songs** only changes what you see. Your current song and queue continue unchanged, and paused music stays paused. Click **Play all** or a song to start playing from the new view. God includes Krishna; the arrow expands or collapses the tree.
- Ctrl+F searches title, artist, album and folder within the selected branch. Clicking a result starts the full folder queue at that song. Esc clears search and closes the queue.
- The list-plus button plays a song next. The queue icon beside volume opens Now Playing and Up Next. Use arrows to reorder upcoming songs, X to remove, or click a title to jump. Shuffle keeps the current track. Repeat cycles off → all → one. Manual Next skips even in repeat-one.
- Minimize or close hides the desktop window. Click the orange tray icon to reopen (check Windows tray overflow). Right-click for playback controls or **Quit Cadence**. The sidebar power button also exits. On restart press Play to resume the saved position. Playback time is checkpointed every three seconds and on pause.
- Media keys and lock-screen metadata use the Chromium Media Session API. Windows decides which active app receives those controls.
- The default is your home directory plus Music, here `C:\Users\Chirag Vasava\Music`. No original is moved, renamed or edited. Add MP3, M4A, AAC, WAV, FLAC or OGG files and click Rescan Library. Empty branches, playlist files, videos and symbolic links are omitted. Hover over the skipped-files count to see mislabeled HTML/error downloads.

## VS Code setup (PowerShell)

Use 64-bit Windows, Node.js 24 LTS, npm, Windows PowerShell 5.1 and Microsoft Edge WebView2 Evergreen. The Microsoft-signed WebView2 SDK components are included. For a clean setup from the supplied project:

```powershell
Set-Location -LiteralPath 'C:\Users\Chirag Vasava\Downloads\Personal\Final Projects\Cadence'
code .
npm.cmd ci
npm.cmd run build
npm.cmd run windows
```

No initialization or installation is needed for the existing built copy. After editing source, quit from the tray and run `npm.cmd start` to rebuild and launch. Dependency installation needs internet once; playback is offline.

```powershell
npm.cmd test          # scanner, cache, queue and byte-range tests
npm.cmd run smoke     # muted desktop test using a separate .smoke profile
npm.cmd run electron  # alternative Electron host
npm.cmd run package   # Windows x64 Electron folder under release
```

**Windows Application Control on this PC blocked the unsigned Electron runtime and FFmpeg.** Use the WebView2 shortcut here. No security setting changes are needed. The alternative Electron build is for systems that permit it; keep the executable with its adjacent files. The two hosts have separate playback state and caches.

## Design and storage

The Windows host runs a native WinForms window and tray icon with WebView2. A Node child listens only on 127.0.0.1:47961 under a random per-launch URL and exits when the host closes. The smoke test uses 47962. Electron uses isolated IPC and an ID-only protocol instead. Both share the React UI, Tailwind CSS, TanStack virtualized lists, byte-range streaming and SQLite worker.

The worker returns cached rows first and checks sizes and modification times in the background. It parses only new or changed files, removes stale rows after a complete scan, and retains cached rows on directory read errors. IDs derive from paths, so renames count as new tracks. The Windows cache is under `%LOCALAPPDATA%\Cadence`; Electron uses its userData directory under AppData. Session state is in the host's local storage.

Codec support depends on the contents of each file and the host decoder. The FLAC fallback copies the original compressed audio without optional tags, avoiding malformed cover artwork. Up to three recent fallback copies are retained under decoded. Other unsupported codecs can use FFmpeg if installed and permitted. Normal playback does not require it. Select Next if a damaged file fails. No cloud service or API key is needed.

## Complete project structure

```text
Cadence/
├── Cadence.lnk                   Windows shortcut (generated)
├── Quit Cadence.lnk              stop and exit shortcut (generated)
├── README.md
├── .gitignore
├── index.html                    HTML and content security policy
├── package.json
├── package-lock.json
├── desktop/
│   ├── backend.cjs               worker bridge, ID allowlist and byte ranges
│   ├── playlists.cjs             named folders and M3U8 references
│   ├── library.mjs               recursive scanner, metadata and SQLite
│   ├── covers.mjs                content-hashed JPEG thumbnail cache
│   ├── worker.mjs                indexing thread entry point
│   ├── decode.cjs                lossless fallback cache
│   ├── windows.ps1               WebView2 window and tray
│   ├── shortcut.ps1              shortcut generator
│   ├── server.cjs                Windows loopback transport
│   ├── bridge.js                 WebView2 renderer adapter
│   ├── main.cjs                  Electron window, tray and protocol
│   ├── preload.cjs               isolated Electron renderer adapter
│   ├── build.mjs                 esbuild WebAssembly + Tailwind/PostCSS
│   ├── package.mjs               Electron packaging
│   ├── icon.ico
│   └── icon.png
├── runtime/                      Microsoft.Web.WebView2 1.0.3537.50 (NuGet)
│   ├── LICENSE.txt
│   ├── Microsoft.Web.WebView2.Core.dll
│   ├── Microsoft.Web.WebView2.WinForms.dll
│   └── WebView2Loader.dll
├── src/
│   ├── main.jsx                  tree, search, track list, queue and controls
│   ├── usePlayer.js              audio, persistence and media keys
│   ├── queue.mjs                 folder filtering and queue logic
│   ├── Playlists.jsx             hearts, playlist sidebar and song picker
│   ├── usePlaylists.js           playlist selection and updates
│   ├── Virtual.jsx               shared virtualized list
│   ├── sort.mjs                  natural text, numeric and timestamp sorting
│   ├── Landscape.jsx             SVG artwork
│   └── style.css
├── tests/
│   ├── player.test.mjs           automated tests
│   ├── playlists.test.mjs        storage, persistence and folder validation
│   ├── art-sort.test.mjs         migration, artwork and ordering tests
│   ├── native.js                 muted WebView2 playback checks
│   └── smoke.cjs                 Electron diagnostic
├── dist/                         generated index.html, app.js and style.css
├── release/Cadence-win32-x64/    generated Electron distribution
├── node_modules/                 installed packages
└── .smoke/                       temporary local test profile
```

The smoke profile may contain music metadata, a test screenshot and cached audio. It is excluded from version control and packaging. Do not share your profile or test directory.
