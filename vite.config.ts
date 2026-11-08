import { defineConfig, type Connect, type Plugin } from "vite";
import { handleMathChat, mathChatStatus } from "./src/exchange/handler";

const BODY_LIMIT = 65_536;

function send(res: Connect.ServerResponse, status: number, body: unknown) {
  res.statusCode = status;
  res.setHeader("content-type", "application/json; charset=utf-8");
  res.setHeader("cache-control", "no-store");
  res.end(JSON.stringify(body));
}

function readBody(req: Connect.IncomingMessage, limit: number) {
  return new Promise<string>((resolve, reject) => {
    const chunks: Buffer[] = [];
    let size = 0;
    req.on("data", (chunk: Buffer) => {
      size += chunk.length;
      if (size > limit) {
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

function mathChatApi(): Plugin {
  const handle: Connect.NextHandleFunction = (req, res, next) => {
    const url = req.url?.split("?")[0];
    if (url !== "/api/chat") return next();
    void (async () => {
      try {
        if (req.method === "GET") {
          send(res, 200, mathChatStatus(process.env));
          return;
        }
        if (req.method !== "POST") {
          send(res, 405, {
            ok: false,
            live: false,
            code: "method",
            message: "Use POST to exchange a mathematical message.",
          });
          return;
        }
        const raw = await readBody(req, BODY_LIMIT);
        const result = await handleMathChat(raw ? JSON.parse(raw) : null, {
          env: process.env,
        });
        send(res, result.status, result.body);
      } catch (error) {
        const tooLarge =
          error instanceof Error &&
          (error as { code?: string }).code === "too_large";
        send(res, tooLarge ? 413 : 400, {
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
  };
  return {
    name: "math-chat-api",
    configureServer(server) {
      server.middlewares.use(handle);
    },
    configurePreviewServer(server) {
      server.middlewares.use(handle);
    },
  };
}

export default defineConfig({
  server: { host: "127.0.0.1" },
  preview: { host: "127.0.0.1" },
  plugins: [mathChatApi()],
});
