// Copyright 2026 ByteLand Technology Limited
// SPDX-License-Identifier: MIT

// Releases the package of the work tree as vX.Y.Z. The CI workflow runs this script on main.
// Usage: node scripts/release.mjs [--dry-run]
//
// 1. Builds the package.
// 2. If no release vX.Y.Z exists, makes the tag at HEAD and a draft release with runtime.js and manifest.json.
//    If the release exists, its files must be equal to the build. If they are not equal, the script stops,
//    because a change to the package must increase COMPAT_VERSION.
// 3. If the release is a draft and RUNTIME_SIGNING_KEY is set, signs the release manifest, checks the
//    signature with `publicKeys` in runtime.config.json, and publishes the release.
//
// The script needs the GitHub CLI (`gh`) with write access to the releases. With --dry-run, it reads only.

import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { downloadAssets, ghApi, listReleases, repository, signAndPublish, uploadAsset } from "./github.mjs";
import { DIST, FILES, ROOT, SIGNING_KEY_ENV, gitCommit, loadPrivateKey, packageDifferences, readConfig } from "./lib.mjs";

const dryRun = process.argv.includes("--dry-run");
const config = readConfig();
const repo = repository();

execFileSync("node", [join(ROOT, "scripts", "build.mjs")], { cwd: ROOT, stdio: "inherit" });
const manifest = JSON.parse(readFileSync(join(DIST, FILES.manifest), "utf8"));
if (manifest.source_dirty) throw new Error("the work tree has changes; the script releases only a clean commit");
const tag = `v${manifest.version}`;
const head = gitCommit();

const releases = listReleases(repo);
let release = releases.find((item) => item.tag_name === tag);
let dir = DIST;

if (release) {
  dir = mkdtempSync(join(tmpdir(), "runtime-release-"));
  downloadAssets(repo, release, [FILES.manifest, FILES.runtime], dir);
  const differences = packageDifferences(dir, DIST);
  if (differences.length > 0) {
    throw new Error(
      `release ${tag} is not equal to the build of ${head} (${differences.join(", ")}). ` +
        "Increase COMPAT_VERSION in ts/compat_version.ts for each change to the package.",
    );
  }
  if (!release.draft) {
    console.log(`Release ${tag} is published and equal to the build. No change.`);
    process.exit(0);
  }
  console.log(`Draft release ${tag} exists and is equal to the build.`);
} else if (dryRun) {
  console.log(`Dry run: make tag ${tag} at ${head} and a draft release with ${FILES.runtime} and ${FILES.manifest}`);
} else {
  const refs = ghApi([`repos/${repo}/git/matching-refs/tags/${tag}`]).filter((ref) => ref.ref === `refs/tags/${tag}`);
  if (refs.length === 0) {
    ghApi(["-X", "POST", `repos/${repo}/git/refs`, "-f", `ref=refs/tags/${tag}`, "-f", `sha=${head}`]);
  } else if (refs[0].object.sha !== head) {
    throw new Error(`tag ${tag} exists at ${refs[0].object.sha}, not at ${head}; increase COMPAT_VERSION`);
  }
  release = ghApi([
    "-X",
    "POST",
    `repos/${repo}/releases`,
    "-f",
    `tag_name=${tag}`,
    "-f",
    `name=${tag}`,
    "-f",
    `body=Browser runtime package ${manifest.version} (interface ${manifest.api}) from ${head}.`,
    "-F",
    "draft=true",
  ]);
  uploadAsset(release, join(DIST, FILES.runtime), FILES.runtime);
  uploadAsset(release, join(DIST, FILES.manifest), FILES.manifest);
  release.assets = [];
  console.log(`Made the draft release ${tag}.`);
}

if (!process.env[SIGNING_KEY_ENV]) {
  console.log(
    `::notice::No ${SIGNING_KEY_ENV} secret. ${tag} stays a draft. ` +
      `Add the secret and run the workflow again, or sign on a local computer: npm run sign-release -- ${tag}`,
  );
  process.exit(0);
}
if (!release) {
  console.log(`Dry run: sign and publish ${tag} after the draft release exists`);
  process.exit(0);
}
signAndPublish({ repo, release, releases, dir, key: loadPrivateKey(), config, dryRun });
