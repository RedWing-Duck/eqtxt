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
    js: "/* MathBridge loopback runtime. Reads XAI_API_KEY from the process environment only. No credential is bundled. */\n",
  },
});
const serverSource = readFileSync(join(stage, "server.mjs"), "utf8");
for (const forbidden of ["mathlive", "@cortex-js/compute-engine", "sk-"]) {
  if (serverSource.includes(forbidden))
    throw Error(`Refusing to package server bundle containing ${forbidden}`);
}
cpSync(join(root, "dist"), join(stage, "dist"), { recursive: true });
cpSync(join(root, "runtime/live-payload.json"), join(stage, "payload.json"));
cpSync(join(root, "runtime/xai-diagnose-request.json"), join(stage, "xai-diagnose-request.json"));
await esbuild.build({
  absWorkingDir: root,
  entryPoints: ["runtime/xai-diagnose.ts"],
  bundle: true,
  platform: "node",
  format: "esm",
  target: "node22",
  outfile: join(stage, "xai-diagnose.mjs"),
  legalComments: "none",
});
const builtFrom = {
  git_commit: gitCommit,
  node: process.version,
  bind: "127.0.0.1",
  default_port: 5173,
  ready: "GET /api/chat",
  exchange: "POST /api/chat",
  provider: "xai",
  endpoint: "https://api.x.ai/v1/responses",
  key_environment_variable: "XAI_API_KEY",
  optional_model_environment_variable: "XAI_MODEL",
  default_model: "grok-4.7",
  optional_provider_switch: "MATHBRIDGE_PROVIDER=openai uses OPENAI_API_KEY and https://api.openai.com/v1/chat/completions",
};
writeFileSync(join(stage, "build.json"), `${JSON.stringify(builtFrom, null, 2)}\n`);
writeFileSync(
  join(stage, "RUN.txt"),
  `MathBridge loopback runtime
Built from git ${gitCommit}
Node 22.12 or newer. Bind is 127.0.0.1 only. No npm install is required.

The process reads XAI_API_KEY from its own environment. Do not put the key in a file, argument, or this directory.
Default model is grok-4.7, the documented xAI chat model id. Override with XAI_MODEL only when that key can call a different documented id. This server does not guess entitlement.
Optional: MATHBRIDGE_PROVIDER=openai and OPENAI_API_KEY select the OpenAI chat-completions path instead.

cd mathbridge-live-runtime
node server.mjs

Ready check, which does not call xAI:
curl -sS http://127.0.0.1:5173/api/chat

Proceed only when configured is true and provider is xai. live is false on this GET until a POST succeeds.
Page: http://127.0.0.1:5173/chat

Do not resend payload.json yet. Run the documented two-field diagnostic once:
node xai-diagnose.mjs
It writes xai-diagnose-result.json. The request body is only model and input, shown in xai-diagnose-request.json. The result keeps the provider error string. It does not write the API key or request headers.

payload.json is one user turn: text "Simplify " plus inline LaTeX \\frac{1}{2}+\\frac{1}{3}.
A live success is HTTP 200 with ok true, live true, provider xai, and a validated message.
A failure JSON has code and upstream.status, upstream.code, upstream.param, and a redacted message. Confirm response.json contains no API key before sharing it.
invalid_parameter means the request body or schema was rejected. model_unavailable means that model id was not found. upstream_auth means the credential was rejected. quota means rate limit or billing. The server does not choose another model. Do not record the API key.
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
