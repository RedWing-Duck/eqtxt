import { createHash } from "node:crypto";
import { spawnSync } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const out = join(root, "dist-eqtxt");
const stage = join(out, "eqtxt-linux-x86_64");
const target = process.argv[2] ?? "tar";
const version = JSON.parse(readFileSync(join(root, "package.json"), "utf8")).version;
if (!["desktop", "deb", "tar"].includes(target)) throw Error(`Unknown package target: ${target}`);
if (process.platform !== "linux" || process.arch !== "x64") {
  throw Error("This package build requires x86-64 Linux");
}

const commit = spawnSync("git", ["rev-parse", "HEAD"], { cwd: root, encoding: "utf8" });
if (commit.status !== 0) throw Error("git rev-parse failed");
const gitCommit = commit.stdout.trim();

const built = spawnSync("npm", ["run", "build:notepad", "--", "--mode", "desktop"], { cwd: root, stdio: "inherit" });
if (built.status !== 0) process.exit(built.status ?? 1);

const flags = spawnSync("pkg-config", ["--cflags", "--libs", "gtk+-3.0", "webkit2gtk-4.1"], {
  encoding: "utf8",
});
if (flags.status !== 0) throw Error(flags.stderr || "GTK 3 and WebKitGTK 4.1 development files are required");
rmSync(stage, { recursive: true, force: true });
mkdirSync(stage, { recursive: true });
const compiled = spawnSync(
  "gcc",
  ["-O2", "-o", join(stage, "eqtxt"), "desktop/eqtxt.c", ...flags.stdout.trim().split(/\s+/)],
  { cwd: root, stdio: "inherit" },
);
if (compiled.status !== 0) process.exit(compiled.status ?? 1);
cpSync(join(root, "dist-notepad"), join(stage, "ui"), { recursive: true });
// WebKit does not execute Vite's module script when the shell opens a file:// URL.
const notepadPage = join(stage, "ui/notepad.html");
const notepadHtml = readFileSync(notepadPage, "utf8");
const moduleScripts = [...notepadHtml.matchAll(/<script type="module" crossorigin src="([^"]+)"><\/script>/g)];
if (moduleScripts.length !== 1) throw Error("Expected one entry script in the desktop notepad");
const [moduleScript, scriptUrl] = moduleScripts[0];
writeFileSync(notepadPage, notepadHtml.replace(moduleScript, `<script defer src="${scriptUrl}"></script>`));
cpSync(join(root, "versions/3-chat"), join(stage, "versions/3-chat"), { recursive: true });
cpSync(join(root, "versions/1-renderer/fonts"), join(stage, "versions/1-renderer/fonts"), {
  recursive: true,
});
cpSync(join(root, "desktop/eqtxt-chat"), join(stage, "eqtxt-chat"));
cpSync(join(root, "LICENSE"), join(stage, "LICENSE"));
    cpSync(join(root, "THIRD-PARTY-NOTICES.md"), join(stage, "THIRD-PARTY-NOTICES.md"));
const ldd = spawnSync("ldd", [join(stage, "eqtxt")], { encoding: "utf8" });
writeFileSync(
  join(stage, "RUN.txt"),
  `EQtxt Linux window
Built from git ${gitCommit} on ${process.platform} ${process.arch}.
No npm and no API key are required.

cd eqtxt-linux-x86_64
./eqtxt
./eqtxt --chat

The window is one local document. ./eqtxt --chat (or ./eqtxt-chat) opens the browser chat page shipped in versions/3-chat. That page does not call a model. Prose and inline equations share a line. Right-click an equation for math tools. Escape leaves an equation. Ctrl+Z undoes document edits. Open and Save read and write a Word .docx whose equations are Office Math. The document is restored from WebKit website data under ~/.local/share/eqtxt when that directory can be written. It is not a PDF or chat export.

Shared libraries reported by ldd:
${ldd.stdout || ldd.stderr}
This build links WebKitGTK 4.1 and GTK 3. A machine without those sonames will not start the executable. Windows is not part of this build.
`,
);
if (target === "desktop") {
  console.log(join(stage, "eqtxt"));
  process.exit(0);
}
if (target === "deb") {
  packageDeb();
  process.exit(0);
}

const archive = join(out, "eqtxt-linux-x86_64.tar.gz");
const tar = spawnSync("tar", ["-C", out, "-czf", archive, "eqtxt-linux-x86_64"], {
  encoding: "utf8",
});
if (tar.status !== 0) throw Error(tar.stderr || "tar failed");
const sha = createHash("sha256").update(readFileSync(archive)).digest("hex");
writeFileSync(join(out, "eqtxt-linux-x86_64.tar.gz.sha256"), `${sha}  eqtxt-linux-x86_64.tar.gz\n`);
const binary = spawnSync("stat", ["-c", "%s", join(stage, "eqtxt")], { encoding: "utf8" });
const packed = spawnSync("stat", ["-c", "%s", archive], { encoding: "utf8" });
process.stdout.write(
  `${sha}  ${archive}\nbuilt from ${gitCommit}\nbinary_bytes ${binary.stdout.trim()}\narchive_bytes ${packed.stdout.trim()}\n`,
);

function packageDeb() {
  const temp = mkdtempSync(join(out, "deb-"));
  try {
    const packageRoot = join(temp, "root");
    const libraryDirectory = join(packageRoot, "usr/lib/eqtxt");
    const binDirectory = join(packageRoot, "usr/bin");
    const applicationsDirectory = join(packageRoot, "usr/share/applications");
    const controlDirectory = join(packageRoot, "DEBIAN");
    for (const directory of [libraryDirectory, binDirectory, applicationsDirectory, controlDirectory]) {
      mkdirSync(directory, { recursive: true });
    }
    cpSync(stage, libraryDirectory, { recursive: true });
    writeFileSync(join(binDirectory, "eqtxt"), '#!/bin/sh\nexec /usr/lib/eqtxt/eqtxt "$@"\n', {
      mode: 0o755,
    });
    writeFileSync(join(applicationsDirectory, "eqtxt.desktop"), `[Desktop Entry]
Type=Application
Name=EQtxt
Exec=/usr/bin/eqtxt
Terminal=false
Categories=Utility;TextEditor;
`);
    const docDirectory = join(packageRoot, "usr/share/doc/eqtxt");
    mkdirSync(docDirectory, { recursive: true });
    writeFileSync(
      join(docDirectory, "copyright"),
      `Format: https://www.debian.org/doc/packaging-manuals/copyright-format/1.0/
Upstream-Name: EQtxt
Source: https://github.com/RedWing-Duck/eqtxt

Files: *
Copyright: 2026 John Holder
License: AGPL-3.0-only

${readFileSync(join(root, "LICENSE"), "utf8")}`,
    );
    writeFileSync(join(controlDirectory, "control"), `Package: eqtxt
Version: ${version}
Architecture: amd64
Maintainer: John Holder <johnholder46@gmail.com>
Depends: libwebkit2gtk-4.1-0, libgtk-3-0
Description: Math-first text editor
 EQtxt edits Markdown, Typst, and Word (DOCX) documents with visual,
 editable equations alongside prose.
`);

    const permissions = spawnSync("chmod", ["-R", "go-w", packageRoot], { stdio: "inherit" });
    if (permissions.error) throw permissions.error;
    if (permissions.status !== 0) throw Error("Could not set Debian package permissions");

    const filename = `eqtxt_${version}_amd64.deb`;
    const packageFile = join(temp, filename);
    const built = spawnSync("dpkg-deb", ["--root-owner-group", "--build", packageRoot, packageFile], {
      stdio: "inherit",
    });
    if (built.error) throw built.error;
    if (built.status !== 0) throw Error("dpkg-deb failed");
    renameSync(packageFile, join(out, filename));
    console.log(join(out, filename));
  } finally {
    rmSync(temp, { recursive: true, force: true });
  }
}
