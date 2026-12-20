// Copyright 2026 ByteLand Technology Limited
// SPDX-License-Identifier: MIT

// Signs dist/manifest.json. Usage: node scripts/sign.mjs [--key PATH] [DIR]
// Without --key, the script reads the PEM key from the RUNTIME_SIGNING_KEY environment variable.

import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { DIST, FILES, loadPrivateKey, rawPublicKey, readConfig, sha256, signBytes } from "./lib.mjs";

const args = process.argv.slice(2);
const keyAt = args.indexOf("--key");
const keyPath = keyAt >= 0 ? args[keyAt + 1] : undefined;
const dir = args.filter((_, i) => i !== keyAt && i !== keyAt + 1)[0] ?? DIST;
const config = readConfig();
const manifestBytes = readFileSync(join(dir, FILES.manifest));
const manifest = JSON.parse(manifestBytes.toString("utf8"));
const runtime = readFileSync(join(dir, FILES.runtime));
if (manifest.package !== config.package) throw new Error(`package ${manifest.package} is not ${config.package}`);
if (manifest.runtime_sha256 !== sha256(runtime) || manifest.runtime_size !== runtime.length) {
  throw new Error("runtime.js does not agree with manifest.json; build again");
}
if (manifest.source_dirty) throw new Error("the build came from a work tree with changes; commit and build again");
const key = loadPrivateKey(keyPath);
writeFileSync(join(dir, FILES.signature), signBytes(manifestBytes, key));
console.log(`Signed ${manifest.package} ${manifest.version} with public key ${rawPublicKey(key)}`);
