import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { createReadStream, existsSync, statSync } from "node:fs";
import { dirname, extname, join, normalize, resolve, sep } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { handleMathChat, mathChatStatus, type ChatEnv, type FetchLike } from "../src/exchange/handler";

const BODY_LIMIT = 65_536;
const HOST = "127.0.0.1";
const PAGES = new Set(["/", "/chat", "/chat/", "/interop", "/interop/"]);
const MIME: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".txt": "text/plain; charset=utf-8",
  ".woff2": "font/woff2",
};

export type LiveServer = {
  url: string;
  port: number;
  close: () => Promise<void>;
};

export function runtimeDist(moduleUrl = import.meta.url) {
  return join(dirname(fileURLToPath(moduleUrl)), "dist");
}

function inside(root: string, target: string) {
  const prefix = root.endsWith(sep) ? root : root + sep;
  return target === root || target.startsWith(prefix);
}

export function resolveDistFile(dist: string, urlPath: string) {
  let decoded: string;
  try {
    decoded = decodeURIComponent(urlPath.split("?")[0]);
  } catch {
    return;
  }
  if (!decoded.startsWith("/") || decoded.includes("\0")) return;
  const cleaned = normalize(decoded).replace(/^[/\\]+/, "");
  if (!cleaned || cleaned === "." || cleaned.startsWith("..") || cleaned.includes(`${sep}..`))
    return;
  const full = join(dist, cleaned);
  if (!inside(dist, full)) return;
  return full;
}

function sendJson(res: ServerResponse, status: number, body: unknown) {
  const payload = JSON.stringify(body);
  res.writeHead(status, {
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store",
    "content-length": Buffer.byteLength(payload),
  });
  res.end(payload);
}

function readBody(req: IncomingMessage) {
  return new Promise<string>((resolve, reject) => {
    const chunks: Buffer[] = [];
    let size = 0;
    req.on("data", (chunk: Buffer) => {
      size += chunk.length;
      if (size > BODY_LIMIT) {
        reject(Object.assign(new Error("too_large"), { code: "too_large" }));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    req.on("error", reject);
  });
}

function sendFile(res: ServerResponse, file: string) {
  if (!existsSync(file)) {
    res.writeHead(404, { "content-type": "text/plain; charset=utf-8" });
    res.end("Not found");
    return;
  }
  const stat = statSync(file);
  if (!stat.isFile()) {
    res.writeHead(404, { "content-type": "text/plain; charset=utf-8" });
    res.end("Not found");
    return;
  }
  res.writeHead(200, {
    "content-type": MIME[extname(file)] ?? "application/octet-stream",
    "content-length": stat.size,
    "cache-control": "no-store",
    "x-content-type-options": "nosniff",
  });
  createReadStream(file).pipe(res);
}

export function startLiveServer(options: {
  dist: string;
  port?: number;
  env?: ChatEnv;
  fetchImpl?: FetchLike;
}): Promise<LiveServer> {
  const dist = options.dist;
  const env = options.env ?? {};
  const server = createServer((req, res) => {
    void (async () => {
      const url = req.url?.split("?")[0] ?? "/";
      try {
        if (url === "/api/chat") {
          if (req.method === "GET") {
            sendJson(res, 200, mathChatStatus(env));
            return;
          }
          if (req.method !== "POST") {
            sendJson(res, 405, {
              ok: false,
              live: false,
              code: "method",
              message: "Use POST to exchange a mathematical message.",
            });
            return;
          }
          const raw = await readBody(req);
          const result = await handleMathChat(raw ? JSON.parse(raw) : null, {
            env,
            fetchImpl: options.fetchImpl,
          });
          sendJson(res, result.status, result.body);
          return;
        }
        if (req.method !== "GET" && req.method !== "HEAD") {
          res.writeHead(405, { "content-type": "text/plain; charset=utf-8" });
          res.end("Method not allowed");
          return;
        }
        if (PAGES.has(url)) {
          sendFile(res, join(dist, "index.html"));
          return;
        }
        const file = resolveDistFile(dist, url);
        if (!file || !existsSync(file)) {
          res.writeHead(404, { "content-type": "text/plain; charset=utf-8" });
          res.end("Not found");
          return;
        }
        sendFile(res, file);
      } catch (error) {
        const tooLarge = error instanceof Error && (error as { code?: string }).code === "too_large";
        sendJson(res, tooLarge ? 413 : 400, {
          ok: false,
          live: false,
          code: tooLarge ? "too_large" : "invalid_request",
          message:
            error instanceof SyntaxError
              ? "Request JSON is malformed. No equation was invented."
              : tooLarge
                ? "Request is too large. No equation was invented."
                : "Request could not be read. No equation was invented.",
        });
      }
    })();
  });
  const port = options.port ?? 0;
  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, HOST, () => {
      const address = server.address();
      const bound = typeof address === "object" && address ? address.port : port;
      resolve({
        url: `http://${HOST}:${bound}`,
        port: bound,
        close: () =>
          new Promise((done, fail) => server.close((error) => (error ? fail(error) : done()))),
      });
    });
  });
}

export function runningAsEntrypoint(moduleUrl = import.meta.url) {
  const argv = process.argv[1];
  if (!argv) return false;
  return moduleUrl === pathToFileURL(resolve(argv)).href;
}

if (runningAsEntrypoint()) {
  const port = Number(process.env.MATHBRIDGE_PORT ?? 5173);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    process.stderr.write("MATHBRIDGE_PORT must be an integer from 1 to 65535.\n");
    process.exit(1);
  }
  const env: ChatEnv = {
    MATHBRIDGE_PROVIDER: process.env.MATHBRIDGE_PROVIDER,
    XAI_API_KEY: process.env.XAI_API_KEY,
    XAI_MODEL: process.env.XAI_MODEL,
    OPENAI_API_KEY: process.env.OPENAI_API_KEY,
    OPENAI_MODEL: process.env.OPENAI_MODEL,
  };
  startLiveServer({ dist: runtimeDist(), port, env })
    .then((live) => {
      const status = mathChatStatus(env);
      process.stdout.write(
        [
          "MathBridge loopback runtime",
          `page ${live.url}/chat`,
          `ready ${live.url}/api/chat`,
          `provider: ${status.provider}`,
          `${status.keyEnvironmentVariable} configured: ${status.configured}`,
          `model: ${status.model}`,
          `endpoint: ${status.endpoint}`,
          "bound to 127.0.0.1 only",
          "",
        ].join("\n"),
      );
    })
    .catch((error: unknown) => {
      process.stderr.write(
        `Runtime failed to start: ${error instanceof Error ? error.message : "unknown error"}\n`,
      );
      process.exit(1);
    });
}
