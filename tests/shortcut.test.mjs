import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import {
  copyFile,
  mkdir,
  mkdtemp,
  realpath,
  rename,
  rm,
  stat,
} from "node:fs/promises";
import os from "node:os";
import path from "node:path";

test(
  "repair both Windows shortcuts after moving the app",
  {
    skip: process.platform !== "win32",
  },
  async (t) => {
    const temp = await mkdtemp(
      path.join(await realpath(os.tmpdir()), "cadence-links-"),
    );
    t.after(() => rm(temp, { recursive: true, force: true }));
    const old = path.join(temp, "Original");
    const root = path.join(temp, "Moved Cadence");
    await mkdir(path.join(old, "desktop"), { recursive: true });
    for (const file of ["shortcut.ps1", "windows.ps1", "icon.ico"])
      await copyFile("desktop/" + file, path.join(old, "desktop", file));
    const repair = (cwd) =>
      execFileSync(
        "powershell.exe",
        ["-NoProfile", "-File", "desktop/shortcut.ps1"],
        { cwd, windowsHide: true },
      );
    repair(old);
    await rename(old, root);
    repair(root);
    const links = JSON.parse(
      execFileSync(
        "powershell.exe",
        [
          "-NoProfile",
          "-Command",
          `
    [Console]::OutputEncoding = [Text.UTF8Encoding]::new($false)
    $shell = New-Object -ComObject WScript.Shell
    Get-ChildItem *.lnk | ForEach-Object { $shell.CreateShortcut($_.FullName) } |
      Select-Object Arguments, WorkingDirectory, IconLocation, TargetPath | ConvertTo-Json
  `,
        ],
        { cwd: root, encoding: "utf8", windowsHide: true },
      ),
    );
    assert.equal(links.length, 2);
    const launch =
      '-NoProfile -STA -WindowStyle Hidden -File "' +
      path.join(root, "desktop", "windows.ps1") +
      '"';
    assert.deepEqual(links.map((l) => l.Arguments).sort(), [
      launch,
      launch + " -QuitIfRunning",
    ]);
    for (const link of links) {
      assert.equal(link.WorkingDirectory, root);
      assert.equal(path.basename(link.TargetPath), "powershell.exe");
      if (link.Arguments === launch)
        assert.equal(
          link.IconLocation,
          path.join(root, "desktop", "icon.ico") + ",0",
        );
    }
    const timestamps = () =>
      Promise.all(
        ["Cadence.lnk", "Quit Cadence.lnk"].map(
          async (name) => (await stat(path.join(root, name))).mtimeMs,
        ),
      );
    const before = await timestamps();
    repair(root);
    assert.deepEqual(await timestamps(), before);
  },
);
