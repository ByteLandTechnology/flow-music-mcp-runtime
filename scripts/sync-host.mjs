// Copyright 2026 ByteLand Technology Limited
// SPDX-License-Identifier: MIT

// Copies ts/ into the ts/ directory of the host repository and checks the interface version.
// Usage: node scripts/sync-host.mjs HOST_DIR
// The script removes .ts files in HOST_DIR/ts/ that do not exist in this repository.

import { copyFileSync, existsSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { join, resolve } from "node:path";
import { ROOT, readConfig, readVersions } from "./lib.mjs";

const host = process.argv[2];
if (!host) {
  console.error("Usage: node scripts/sync-host.mjs HOST_DIR");
  process.exit(2);
}
const hostTs = join(resolve(host), "ts");
if (!existsSync(hostTs)) throw new Error(`${hostTs} does not exist`);

const config = readConfig();
const { version, api } = readVersions(config);
const hostCompat = join(resolve(host), "src", "compat.rs");
if (existsSync(hostCompat)) {
  const match = readFileSync(hostCompat, "utf8").match(/const HOST_API: \(u32, u32\) = \((\d+), (\d+)\);/);
  if (!match) throw new Error("src/compat.rs of the host has no HOST_API constant");
  const [major, minor] = api.split(".").map(Number);
  const [hostMajor, hostMinor] = [Number(match[1]), Number(match[2])];
  if (major !== hostMajor || minor < hostMinor) {
    throw new Error(`interface ${api} of this package does not agree with HOST_API ${hostMajor}.${hostMinor} of the host`);
  }
  console.log(`Interface ${api} agrees with HOST_API ${hostMajor}.${hostMinor} of the host`);
} else {
  console.log("The host has no src/compat.rs; the script does not check the interface version");
}

const source = readdirSync(join(ROOT, "ts")).filter((name) => name.endsWith(".ts"));
let removed = 0;
for (const name of readdirSync(hostTs)) {
  if (name.endsWith(".ts") && !source.includes(name)) {
    rmSync(join(hostTs, name));
    removed += 1;
  }
}
for (const name of source) copyFileSync(join(ROOT, "ts", name), join(hostTs, name));
console.log(`Copied ${source.length} files of ${config.package} ${version} to ${hostTs}; removed ${removed} files`);
