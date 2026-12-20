// Copyright 2026 ByteLand Technology Limited
// SPDX-License-Identifier: MIT

// Uploads, signs, and publishes the release vX.Y.Z of the package of the work tree.
// The CI workflow runs this script on main after release-please made the draft release.
// Usage: node scripts/release.mjs [--dry-run]
//
// 1. Builds the package.
// 2. If the release vX.Y.Z is published, the script stops.
//    If it is a draft with no package files (the release-please draft), the tag must point to HEAD.
//    Then the script uploads runtime.js and manifest.json.
//    If it is a draft with package files, the files must be equal to the build.
//    If no release exists, the script makes the tag at HEAD and a draft release with the package files.
// 3. If RUNTIME_SIGNING_KEY is set, signs the release manifest, checks the signature with
//    `publicKeys` in runtime.config.json, and publishes the release.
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

/** Returns the commit of the tag, or null when the tag does not exist. */
function tagCommit() {
  const refs = ghApi([`repos/${repo}/git/matching-refs/tags/${tag}`]).filter((ref) => ref.ref === `refs/tags/${tag}`);
  if (refs.length === 0) return null;
  const { type, sha } = refs[0].object;
  return type === "tag" ? ghApi([`repos/${repo}/git/tags/${sha}`]).object.sha : sha;
}

/** Uploads the package files of the build to the draft release. */
function uploadPackage() {
  if (dryRun) {
    console.log(`Dry run: upload ${FILES.runtime} and ${FILES.manifest} to ${tag}`);
    return;
  }
  uploadAsset(release, join(DIST, FILES.runtime), FILES.runtime);
  uploadAsset(release, join(DIST, FILES.manifest), FILES.manifest);
  release = ghApi([`repos/${repo}/releases/${release.id}`]);
}

const packaged = (item) => [FILES.manifest, FILES.runtime].every((name) => item.assets.some((a) => a.name === name));

if (release && !release.draft) {
  console.log(`Release ${tag} is published. No change.`);
  process.exit(0);
} else if (release && packaged(release)) {
  dir = mkdtempSync(join(tmpdir(), "runtime-release-"));
  downloadAssets(repo, release, [FILES.manifest, FILES.runtime], dir);
  const differences = packageDifferences(dir, DIST);
  if (differences.length > 0) {
    throw new Error(`draft release ${tag} is not equal to the build of ${head} (${differences.join(", ")})`);
  }
  console.log(`Draft release ${tag} exists and is equal to the build.`);
} else if (release) {
  const at = tagCommit();
  if (at !== head) throw new Error(`tag ${tag} points to ${at ?? "nothing"}, not to ${head}; run the workflow on the tag commit`);
  if (release.assets.length > 0) throw new Error(`draft release ${tag} has only some package files; delete them first`);
  uploadPackage();
  console.log(`Uploaded the package files to the draft release ${tag}.`);
} else if (dryRun) {
  console.log(`Dry run: make tag ${tag} at ${head} and a draft release with ${FILES.runtime} and ${FILES.manifest}`);
} else {
  const at = tagCommit();
  if (at === null) {
    ghApi(["-X", "POST", `repos/${repo}/git/refs`, "-f", `ref=refs/tags/${tag}`, "-f", `sha=${head}`]);
  } else if (at !== head) {
    throw new Error(`tag ${tag} exists at ${at}, not at ${head}`);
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
  uploadPackage();
  console.log(`Made the draft release ${tag}.`);
}

if (!process.env[SIGNING_KEY_ENV]) {
  console.log(
    `::notice::No ${SIGNING_KEY_ENV} secret. ${tag} stays a draft. ` +
      `Add the secret and run the workflow again, or sign on a local computer: npm run sign-release -- ${tag}`,
  );
  process.exit(0);
}
if (!release || !packaged(release)) {
  console.log(`Dry run: sign and publish ${tag} after the upload`);
  process.exit(0);
}
signAndPublish({ repo, release, releases, dir, key: loadPrivateKey(), config, dryRun });
