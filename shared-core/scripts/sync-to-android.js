"use strict";
const fs = require("fs");
const path = require("path");

const CORE = path.resolve(__dirname, "..");
const ASSETS = path.resolve(CORE, "..", "android-app", "app", "src", "main", "assets");

function copyDir(src, dst) {
  fs.mkdirSync(dst, { recursive: true });
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    const s = path.join(src, entry.name);
    const d = path.join(dst, entry.name);
    if (entry.isDirectory()) copyDir(s, d);
    else fs.copyFileSync(s, d);
  }
}

fs.rmSync(ASSETS, { recursive: true, force: true });
copyDir(path.join(CORE, "db"), path.join(ASSETS, "db"));
copyDir(path.join(CORE, "assets", "katex"), path.join(ASSETS, "katex"));
copyDir(path.join(CORE, "physics-stage"), path.join(ASSETS, "physics-stage"));
console.log("Synced shared-core -> android-app/app/src/main/assets");
