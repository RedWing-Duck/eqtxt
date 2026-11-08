import { createHash } from "node:crypto";
import { spawnSync } from "node:child_process";
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import * as esbuild from "esbuild";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const out = join(root, "dist-runtime");
const stage = join(out, "mathbridge-live-runtime");
const commit = spawnSync("git", ["rev-parse", "HEAD"], { cwd: root, encoding: "utf8" });
if (commit.status !== 0) throw Error("git rev-parse failed");
const gitCommit = commit.stdout.trim();

if (process.env.MATHBRIDGE_SKIP_CLIENT_BUILD !== "1") {
  const build = spawnSync("npm", ["run", "build"], {
    cwd: root,
    stdio: "inherit",
    env: process.env,
  });
  if (build.status !== 0) process.exit(build.status ?? 1);
}

rmSync(stage, { recursive: true, force: true });
mkdirSync(stage, { recursive: true });
await esbuild.build({
  absWorkingDir: root,
  entryPoints: ["server/live-server.ts"],
  bundle: true,
  platform: "node",
  format: "esm",
  target: "node22",
  outfile: join(stage, "server.mjs"),
  legalComments: "none",
  banner: {
    js: "/* MathBridge loopback runtime. Reads OPENAI_API_KEY from the process environment only. No credential is bundled. */\n",
  },
});
const serverSource = readFileSync(join(stage, "server.mjs"), "utf8");
for (const forbidden of ["mathlive", "@cortex-js/compute-engine", "sk-"]) {
  if (serverSource.includes(forbidden))
    throw Error(`Refusing to package server bundle containing ${forbidden}`);
}
cpSync(join(root, "dist"), join(stage, "dist"), { recursive: true });
cpSync(join(root, "runtime/live-payload.json"), join(stage, "payload.json"));
const builtFrom = {
  git_commit: gitCommit,
  node: process.version,
  bind: "127.0.0.1",
  default_port: 5173,
  ready: "GET /api/chat",
  exchange: "POST /api/chat",
  provider: "openai",
  endpoint: "https://api.openai.com/v1/chat/completions",
  key_environment_variable: "OPENAI_API_KEY",
  optional_model_environment_variable: "OPENAI_MODEL",
  default_model: "gpt-4o-mini",
};
writeFileSync(join(stage, "build.json"), `${JSON.stringify(builtFrom, null, 2)}\n`);
writeFileSync(
  join(stage, "RUN.txt"),
  `MathBridge loopback runtime
Built from git ${gitCommit}
Node 22.12 or newer. Bind is 127.0.0.1 only. No npm install is required.

The process reads OPENAI_API_KEY from its own environment. Do not put the key in a file, argument, or this directory.

cd mathbridge-live-runtime
OPENAI_API_KEY="$OPENAI_API_KEY" node server.mjs

Ready check, which does not call OpenAI:
curl -sS http://127.0.0.1:5173/api/chat

Proceed only when configured is true. live is false on this GET until a POST succeeds.
Page: http://127.0.0.1:5173/chat

One bounded live check is a single browser send on that page, or a single curl, not both and not a loop.
Optional curl contract, one request:
curl -sS -D - http://127.0.0.1:5173/api/chat -H 'content-type: application/json' --data-binary @payload.json -o response.json

A live success is HTTP 200 with ok true, live true, provider openai, and a validated message. Record the browser only after that reply is visible. Do not record the API key.
`,
);
const archive = join(out, "mathbridge-live-runtime.tar.gz");
const tar = spawnSync("tar", ["-C", out, "-czf", archive, "mathbridge-live-runtime"], {
  cwd: root,
  encoding: "utf8",
});
if (tar.status !== 0) throw Error(tar.stderr || "tar failed");
const sha256 = createHash("sha256").update(readFileSync(archive)).digest("hex");
writeFileSync(join(out, "mathbridge-live-runtime.tar.gz.sha256"), `${sha256}  mathbridge-live-runtime.tar.gz\n`);
process.stdout.write(`${sha256}  ${archive}\nbuilt from ${gitCommit}\n`);
