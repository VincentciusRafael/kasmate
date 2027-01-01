// Static build step for Vercel: copy only runtime browser/PWA assets into dist/.
// api/ stays at the repository root so Vercel deploys it as a Serverless Function.
import { cpSync, existsSync, mkdirSync, rmSync } from "node:fs";
import { join } from "node:path";

const root = process.cwd();
const outDir = join(root, "dist");

const ENTRIES = [
  "index.html",
  "manifest.webmanifest",
  "sw.js",
  "css",
  "js",
  "icons"
];

rmSync(outDir, { recursive: true, force: true });
mkdirSync(outDir, { recursive: true });

for (const entry of ENTRIES) {
  const src = join(root, entry);
  if (!existsSync(src)) {
    throw new Error(`Missing required static asset: ${entry}`);
  }
  cpSync(src, join(outDir, entry), { recursive: true });
}

console.log(`build ok: copied ${ENTRIES.length} entries to dist/`);
