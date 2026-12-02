import { createHash } from "node:crypto";
import { spawnSync } from "node:child_process";
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const out = join(root, "dist-eqtxt");
const stage = join(out, "eqtxt-linux-x86_64");
const commit = spawnSync("git", ["rev-parse", "HEAD"], { cwd: root, encoding: "utf8" });
if (commit.status !== 0) throw Error("git rev-parse failed");
const gitCommit = commit.stdout.trim();

const built = spawnSync("npm", ["run", "build:notepad"], { cwd: root, stdio: "inherit" });
if (built.status !== 0) process.exit(built.status ?? 1);

const flags = spawnSync("pkg-config", ["--cflags", "--libs", "webkit2gtk-4.1"], {
  encoding: "utf8",
});
if (flags.status !== 0) throw Error(flags.stderr || "webkit2gtk-4.1 is not installed");
rmSync(stage, { recursive: true, force: true });
mkdirSync(stage, { recursive: true });
const compiled = spawnSync(
  "gcc",
  ["-O2", "-o", join(stage, "eqtxt"), "desktop/eqtxt.c", ...flags.stdout.trim().split(/\s+/)],
  { cwd: root, stdio: "inherit" },
);
if (compiled.status !== 0) process.exit(compiled.status ?? 1);
cpSync(join(root, "dist-notepad"), join(stage, "ui"), { recursive: true });
cpSync(join(root, "versions/3-chat"), join(stage, "versions/3-chat"), { recursive: true });
cpSync(join(root, "versions/1-renderer/fonts"), join(stage, "versions/1-renderer/fonts"), {
  recursive: true,
});
cpSync(join(root, "desktop/eqtxt-chat"), join(stage, "eqtxt-chat"));
spawnSync("chmod", ["755", join(stage, "eqtxt-chat")]);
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
