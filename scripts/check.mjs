// Build gate for a no-bundler static app: syntax-check every browser script + server function,
// scan for leaked secret-looking strings, and assert the service worker never caches /api/.
import { execFileSync } from "node:child_process";
import { readdirSync, existsSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";

const root = process.cwd();
const targets = [];
for (const dir of ["js", "api", "scripts"]) {
  const abs = join(root, dir);
  if (!existsSync(abs)) continue;
  for (const name of readdirSync(abs)) {
    if (dir === "api" && name.endsWith(".ts")) continue; // TypeScript checked by tsc.
    if (/\.(js|mjs)$/.test(name)) targets.push(join(abs, name));
  }
}
targets.push(join(root, "sw.js"));

let failed = 0;
for (const file of targets) {
  try {
    execFileSync(process.execPath, ["--check", file], { stdio: "pipe" });
  } catch (err) {
    failed += 1;
    console.error(`FAIL ${file}\n${err.stderr ? err.stderr.toString() : String(err)}`);
  }
}

// Secret scan: real keys must never live in the repo (not even .env.example).
const SECRET_PATTERNS = [
  /AIza[0-9A-Za-z_-]{30,}/,
  /AQ\.Ab8[0-9A-Za-z_-]{20,}/,
  /sbp_[a-f0-9]{30,}/,
  /sb_secret_[A-Za-z0-9_-]{10,}/,
  /sb_publishable_[A-Za-z0-9_-]{20,}/
];
function walk(dir) {
  for (const name of readdirSync(dir)) {
    if (name === "node_modules" || name === ".git" || name === "icons") continue;
    const abs = join(dir, name);
    const st = statSync(abs);
    if (st.isDirectory()) walk(abs);
    else if (st.size < 2_000_000 && /\.(js|mjs|ts|json|md|html|css|sql|example|webmanifest)$/.test(name) || name === ".env.example") {
      const text = readFileSync(abs, "utf8");
      for (const re of SECRET_PATTERNS) {
        if (re.test(text)) {
          failed += 1;
          console.error(`SECRET-LIKE VALUE in ${relative(root, abs)} (pattern ${re})`);
        }
      }
    }
  }
}
walk(root);

// Offline safety: /api/ must be bypassed before any cache lookup in the service worker.
const sw = readFileSync(join(root, "sw.js"), "utf8");
const apiGuard = sw.indexOf("pathname.startsWith('/api/')");
const firstCache = sw.indexOf("caches.match(");
if (apiGuard < 0 || firstCache < 0 || apiGuard > sw.indexOf("event.respondWith")) {
  failed += 1;
  console.error("FAIL sw.js: /api/ guard must return before any cache handling");
}

if (failed) process.exit(1);
console.log(`check ok: ${targets.length} scripts, 0 secret-like values, sw api guard present`);
