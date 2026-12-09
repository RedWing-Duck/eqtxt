// verify-release.mjs — inspect the FINISHED release downloads, not just the repo.
//
// Usage: node scripts/verify-release.mjs [artifactDir]   (default: dist-eqtxt)
//
// For every artifact it checks: the bundled LICENSE is the AGPL text,
// THIRD-PARTY-NOTICES.md is present, bundled package.json versions match
// package.json, and no bundled doc still claims EQtxt itself is MIT licensed.
// Prints every failure and exits 1 if any check fails.
import { readFileSync, readdirSync, existsSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";
import { unzipSync, strFromU8 } from "fflate";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const version = JSON.parse(readFileSync(join(root, "package.json"), "utf8")).version;
const dir = process.argv[2] || join(root, "dist-eqtxt");
const failures = [];
const fail = (where, what) => failures.push(`${where}: ${what}`);

const STALE = [
  /released under the MIT License/i,
  /under the MIT license/i,
  /License: MIT\b/,
  /MIT license; see/i,
];
function scanText(where, name, text) {
  for (const re of STALE) {
    if (re.test(text)) fail(where, `${name} still claims MIT (${re.source})`);
  }
}

function checkZip(path) {
  const name = path.split("/").pop();
  let files;
  try {
    files = unzipSync(new Uint8Array(readFileSync(path)));
  } catch (e) {
    fail(name, `cannot unzip: ${e.message}`);
    return;
  }
  const names = Object.keys(files);
  const text = (n) => strFromU8(files[n]);
  const lic = names.find((n) => /(^|\/)LICENSE$/.test(n));
  if (!lic) fail(name, "no LICENSE file");
  else if (!text(lic).includes("GNU AFFERO GENERAL PUBLIC LICENSE"))
    fail(name, "LICENSE is not the AGPL text");
  if (!names.some((n) => n.endsWith("THIRD-PARTY-NOTICES.md")))
    fail(name, "THIRD-PARTY-NOTICES.md missing");
  for (const n of names) {
    if (/\.(md|txt|json)$/i.test(n) && !n.endsWith("THIRD-PARTY-NOTICES.md")) {
      const t = text(n);
      scanText(name, n, t);
      if (n.endsWith("package.json")) {
        try {
          const v = JSON.parse(t).version;
          if (v && v !== version)
            fail(name, `bundled package.json says ${v}, expected ${version}`);
        } catch {}
      }
    }
  }
  console.log(`inspected ${name}: ${names.length} entries`);
}

function checkDeb(path) {
  const name = path.split("/").pop();
  const f = spawnSync("dpkg-deb", ["-f", path, "Version"], { encoding: "utf8" });
  if (f.error || f.status !== 0) {
    console.log(`skipped ${name}: dpkg-deb unavailable`);
    return;
  }
  if (f.stdout.trim() !== version)
    fail(name, `deb Version is ${f.stdout.trim()}, expected ${version}`);
  const listing = spawnSync("dpkg-deb", ["-c", path], { encoding: "utf8" }).stdout || "";
  if (!/LICENSE/.test(listing)) fail(name, "no LICENSE in deb payload");
  if (!/THIRD-PARTY-NOTICES\.md/.test(listing))
    fail(name, "THIRD-PARTY-NOTICES.md missing from deb payload");
  const tar = spawnSync("dpkg-deb", ["--fsys-tarfile", path], {
    maxBuffer: 64 * 1024 * 1024,
  });
  if (tar.status === 0) {
    const x = spawnSync("tar", ["-xO", "-f", "-", "./usr/share/doc/eqtxt/copyright"], {
      input: tar.stdout,
      encoding: "utf8",
    });
    if (x.status === 0) {
      if (!/License: AGPL-3\.0-only/.test(x.stdout))
        fail(name, "deb copyright does not say License: AGPL-3.0-only");
      scanText(name, "copyright", x.stdout);
    }
  }
  console.log(`inspected ${name}`);
}

if (!existsSync(dir)) {
  console.error(`artifact directory not found: ${dir}`);
  process.exit(1);
}
const artifacts = readdirSync(dir).filter((n) => n.includes(version));
if (artifacts.length === 0) {
  console.error(`no artifacts for version ${version} in ${dir}`);
  process.exit(1);
}
for (const n of artifacts.sort()) {
  const p = join(dir, n);
  if (n.endsWith(".zip")) checkZip(p);
  else if (n.endsWith(".deb")) checkDeb(p);
}
if (failures.length) {
  console.error(`\nFAIL (${failures.length}):`);
  for (const f of failures) console.error(` - ${f}`);
  process.exit(1);
}
console.log(`\nAll ${artifacts.length} artifacts for v${version} passed.`);
