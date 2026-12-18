// Copyright 2026 ByteLand Technology Limited
// SPDX-License-Identifier: MIT

// Builds dist/runtime.js and dist/manifest.json. The manifest is not signed.

import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import {
  DIST,
  FILES,
  MANIFEST_FORMAT,
  bundle,
  gitCommit,
  gitDirty,
  readConfig,
  readVerifiedBuilds,
  readVersions,
  sha256,
} from "./lib.mjs";

const config = readConfig();
const { version, api } = readVersions(config);
mkdirSync(DIST, { recursive: true });
const runtime = bundle(config, join(DIST, FILES.runtime));
const manifest = {
  format: MANIFEST_FORMAT,
  package: config.package,
  version,
  api,
  runtime_sha256: sha256(runtime),
  runtime_size: runtime.length,
  verified_builds: config.verifiedBuilds ? readVerifiedBuilds() : [],
  source_commit: gitCommit(),
  source_dirty: gitDirty(),
};
writeFileSync(join(DIST, FILES.manifest), `${JSON.stringify(manifest, null, 2)}\n`);
console.log(`Built ${config.package} ${version} (interface ${api}, ${runtime.length} bytes, sha256 ${manifest.runtime_sha256})`);
