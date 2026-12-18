// Copyright 2026 ByteLand Technology Limited
// SPDX-License-Identifier: MIT

// Checks a signed package. Usage: node scripts/verify.mjs --public-key BASE64 [DIR]

import { DIST, readConfig, verifyPackage } from "./lib.mjs";

const args = process.argv.slice(2);
const at = args.indexOf("--public-key");
if (at < 0 || !args[at + 1]) {
  console.error("Usage: node scripts/verify.mjs --public-key BASE64 [DIR]");
  process.exit(2);
}
const dir = args.filter((_, i) => i !== at && i !== at + 1)[0] ?? DIST;
const manifest = verifyPackage(dir, [args[at + 1]], readConfig());
console.log(`OK: ${manifest.package} ${manifest.version} (interface ${manifest.api}, ${manifest.verified_builds.length} verified builds)`);
