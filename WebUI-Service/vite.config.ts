import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { IncomingMessage, ServerResponse } from "node:http";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig, loadEnv, type Plugin } from "vite";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DEMO_IMAGE_DIR = path.join(os.tmpdir(), "athletecare-demo-images");
const DEMO_IMAGE_TYPES: Record<string, string> = {
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".gif": "image/gif",
};

function readBody(req: IncomingMessage) {
  return new Promise<Buffer>((resolve, reject) => {
    const chunks: Buffer[] = [];
    req.on("data", (chunk) => chunks.push(Buffer.from(chunk)));
    req.on("end", () => resolve(Buffer.concat(chunks)));
    req.on("error", reject);
  });
}

/** Hosts a local X-ray so Image Analyser can download it like any other URL. */
function demoImageHost(): Plugin {
  return {
    name: "athletecare-demo-images",
    configureServer(server) {
      fs.mkdirSync(DEMO_IMAGE_DIR, { recursive: true });
      server.middlewares.use(async (req, res, next) => {
        const url = req.url?.split("?")[0] ?? "";
        if (req.method === "GET" && url.startsWith("/demo-images/")) {
          serveDemoImage(url, res);
          return;
        }
        if (req.method === "POST" && url === "/demo-images") {
          await storeDemoImage(req, res);
          return;
        }
        next();
      });
    },
  };
}

function serveDemoImage(url: string, res: ServerResponse) {
  const name = path.basename(url);
  const file = path.join(DEMO_IMAGE_DIR, name);
  if (!file.startsWith(DEMO_IMAGE_DIR) || !fs.existsSync(file)) {
    res.statusCode = 404;
    res.end("Not found");
    return;
  }
  res.setHeader("Content-Type", DEMO_IMAGE_TYPES[path.extname(name).toLowerCase()] ?? "application/octet-stream");
  fs.createReadStream(file).pipe(res);
}

async function storeDemoImage(req: IncomingMessage, res: ServerResponse) {
  try {
    const body = JSON.parse((await readBody(req)).toString("utf8")) as {
      filename?: string;
      dataBase64?: string;
    };
    const ext = path.extname(body.filename || "").toLowerCase();
    if (!DEMO_IMAGE_TYPES[ext] || !body.dataBase64) {
      res.statusCode = 400;
      res.end(JSON.stringify({ error: "Use a PNG, JPG, WEBP, or GIF radiograph." }));
      return;
    }
    const bytes = Buffer.from(body.dataBase64, "base64");
    if (bytes.length > 8 * 1024 * 1024) {
      res.statusCode = 413;
      res.end(JSON.stringify({ error: "Image is larger than 8 MB." }));
      return;
    }
    const id = `${Date.now()}-${Math.random().toString(16).slice(2)}${ext}`;
    fs.writeFileSync(path.join(DEMO_IMAGE_DIR, id), bytes);
    res.setHeader("Content-Type", "application/json");
    res.end(JSON.stringify({ url: `http://127.0.0.1:8004/demo-images/${id}` }));
  } catch {
    res.statusCode = 400;
    res.end(JSON.stringify({ error: "Could not store the image." }));
  }
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), "");
  const webhookUrl =
    env.N8N_WEBHOOK_URL || "http://127.0.0.1:5678/webhook/athletecare-triage";
  let webhookOrigin = "http://127.0.0.1:5678";
  let webhookPath = "/webhook/athletecare-triage";
  try {
    const u = new URL(webhookUrl);
    webhookOrigin = u.origin;
    webhookPath = `${u.pathname}${u.search}`;
  } catch {
    /* keep defaults */
  }

  return {
    plugins: [react(), tailwindcss(), demoImageHost()],
    resolve: {
      alias: {
        "@": path.resolve(__dirname, "./src"),
      },
    },
    server: {
      host: "0.0.0.0",
      port: 8004,
      proxy: {
        "/api/ollama": {
          target: env.OLLAMA_URL || "http://127.0.0.1:11434",
          changeOrigin: true,
          rewrite: (p) => p.replace(/^\/api\/ollama/, ""),
        },
        "/api/triage": {
          target: webhookOrigin,
          changeOrigin: true,
          rewrite: () => webhookPath,
          timeout: 600_000,
          proxyTimeout: 600_000,
        },
      },
    },
    preview: {
      host: "0.0.0.0",
      port: 8004,
    },
  };
});
