import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const frontendRoot = path.resolve(__dirname, "..");
const publicDir = path.join(frontendRoot, "public");

const swPath = path.join(publicDir, "sw.js");
const pkgPath = path.join(frontendRoot, "package.json");
const manifestPath = path.join(frontendRoot, "app", "manifest.ts");

const hash = crypto.createHash("sha256");
for (const file of [swPath, pkgPath, manifestPath]) {
  if (fs.existsSync(file)) {
    hash.update(fs.readFileSync(file));
  }
}

const envSha = process.env.GITHUB_SHA || process.env.RENDER_GIT_COMMIT || process.env.VERCEL_GIT_COMMIT_SHA;
if (envSha) {
  hash.update(envSha);
}

const buildId = hash.digest("hex").slice(0, 12);
const outPath = path.join(publicDir, "sw-version.js");
fs.writeFileSync(outPath, `self.__MEDLENS_BUILD_HASH__ = "${buildId}";\n`, "utf8");
console.log(`[MedLens PWA] Stamped sw-version.js with build hash ${buildId}`);
