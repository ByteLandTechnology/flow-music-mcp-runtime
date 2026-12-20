// Copyright 2026 ByteLand Technology Limited
// SPDX-License-Identifier: MIT

// Signs a draft GitHub release on this computer and publishes it.
// Usage: node scripts/sign-release.mjs vX.Y.Z [--key PATH]
//
// The script needs the GitHub CLI (`gh`) with access to the repository. It builds the
// package from the tag on this computer, and signs only when the release files are
// equal to the local build. Thus the signature does not depend on the CI build.

import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { downloadAssets, listReleases, repository, signAndPublish } from "./github.mjs";
import { DIST, FILES, ROOT, gitCommit, gitDirty, loadPrivateKey, readConfig } from "./lib.mjs";

const args = process.argv.slice(2);
const tag = args[0];
const keyAt = args.indexOf("--key");
if (!tag || !/^v\d+\.\d+\.\d+$/.test(tag)) {
  console.error("Usage: node scripts/sign-release.mjs vX.Y.Z [--key PATH]");
  process.exit(2);
}
const run = (cmd, cmdArgs) => execFileSync(cmd, cmdArgs, { cwd: ROOT, encoding: "utf8" }).trim();

run("git", ["fetch", "--tags", "--quiet"]);
const tagCommit = run("git", ["rev-parse", `${tag}^{commit}`]);
if (gitDirty()) throw new Error("the work tree has changes; commit or stash them first");
if (gitCommit() !== tagCommit) throw new Error(`HEAD is not ${tag}; run \`git checkout ${tag}\` first`);

const key = loadPrivateKey(keyAt >= 0 ? args[keyAt + 1] : undefined);
execFileSync("node", [join(ROOT, "scripts", "build.mjs")], { cwd: ROOT, stdio: "inherit" });
const repo = repository();
const releases = listReleases(repo);
const release = releases.find((item) => item.tag_name === tag);
if (!release) throw new Error(`release ${tag} does not exist`);
if (!release.draft) throw new Error(`release ${tag} is published; the script signs only a draft release`);
const remote = mkdtempSync(join(tmpdir(), "runtime-release-"));
downloadAssets(repo, release, [FILES.manifest, FILES.runtime], remote);
for (const name of [FILES.manifest, FILES.runtime]) {
  if (!readFileSync(join(remote, name)).equals(readFileSync(join(DIST, name)))) {
    throw new Error(`${name} of release ${tag} is not equal to the local build; do not sign`);
  }
}
signAndPublish({ repo, release, releases, dir: remote, key, config: readConfig(), dryRun: false });
