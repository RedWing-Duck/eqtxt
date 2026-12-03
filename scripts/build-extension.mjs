import { execFileSync } from "node:child_process";
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { crc32, deflateSync } from "node:zlib";

const extension = new URL("../versions/2-browser-extension/", import.meta.url);
const renderer = new URL("../versions/1-renderer/", import.meta.url);
const dist = new URL("dist/", extension);

function pngChunk(type, data) {
  const name = Buffer.from(type);
  const length = Buffer.alloc(4);
  const checksum = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  checksum.writeUInt32BE(crc32(Buffer.concat([name, data])));
  return Buffer.concat([length, name, data, checksum]);
}

function makeIcon() {
  const size = 128;
  const header = Buffer.alloc(13);
  header.writeUInt32BE(size, 0);
  header.writeUInt32BE(size, 4);
  header[8] = 8;
  header[9] = 2; // RGB
  const stride = 1 + size * 3;
  const pixels = Buffer.alloc(size * stride);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const stem = x >= 43 && x < 56 && y >= 31 && y < 97;
      const bars = x >= 43 && ((x < 85 && y >= 31 && y < 44) ||
        (x < 77 && y >= 57 && y < 70));
      const offset = y * stride + 1 + x * 3;
      pixels.set(stem || bars ? [255, 255, 255] : [32, 99, 79], offset);
    }
  }
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    pngChunk("IHDR", header),
    pngChunk("IDAT", deflateSync(pixels)),
    pngChunk("IEND", Buffer.alloc(0)),
  ]);
}

const build = await mkdtemp(join(tmpdir(), "eqtxt-renderer-"));
try {
  // Build from current sources while leaving the checked-in standalone renderer intact.
  execFileSync("npm", ["run", "build:renderer", "--", "--outDir", build], {
    cwd: new URL("../", import.meta.url),
    stdio: "inherit",
  });
  await rm(dist, { recursive: true, force: true });
  await mkdir(new URL("icons/", dist), { recursive: true });
  const css = await readFile(join(build, "eqtxt-renderer.css"), "utf8");
  await Promise.all([
    cp(new URL("manifest.json", extension), new URL("manifest.json", dist)),
    cp(new URL("src/", extension), new URL("src/", dist), { recursive: true }),
    cp(new URL("fonts/", renderer), new URL("fonts/", dist), { recursive: true }),
    cp(join(build, "eqtxt-renderer.iife.js"), new URL("eqtxt-renderer.iife.js", dist)),
    // Keep the renderer's global rules off the host page.
    writeFile(new URL("eqtxt-renderer.css", dist),
      `@scope (.eqtxt-extension-panel) {\n${css.replace(/^:root\b/, ":scope")}\n}\n`),
    writeFile(new URL("icons/128.png", dist), makeIcon()),
  ]);
} finally {
  await rm(build, { recursive: true, force: true });
}
