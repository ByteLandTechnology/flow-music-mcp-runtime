// Copyright 2026 ByteLand Technology Limited
// SPDX-License-Identifier: MIT

// GitHub release functions of the release scripts. They use the GitHub CLI (`gh api`),
// because the REST endpoints also give draft releases and their files.

import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { FILES, compareVersions, rawPublicKey, signBytes, verifyPackage } from "./lib.mjs";

/** Runs `gh api` and returns the parsed JSON result, or the raw bytes when `raw` is true. */
export function ghApi(args, { raw = false, input } = {}) {
  const out = execFileSync("gh", ["api", ...args, ...(input ? ["--input", input] : [])], {
    encoding: raw ? "buffer" : "utf8",
    maxBuffer: 64 * 1024 * 1024,
    stdio: ["ignore", "pipe", "inherit"],
  });
  if (raw) return out;
  return out.trim() === "" ? null : JSON.parse(out);
}

/** Returns the `owner/name` of the repository from `GITHUB_REPOSITORY` or from `gh`. */
export function repository() {
  if (process.env.GITHUB_REPOSITORY) return process.env.GITHUB_REPOSITORY;
  return execFileSync("gh", ["repo", "view", "--json", "nameWithOwner", "--jq", ".nameWithOwner"], {
    encoding: "utf8",
  }).trim();
}

/** Returns all releases of the repository, with the draft releases. */
export function listReleases(repo) {
  const releases = [];
  for (let page = 1; ; page += 1) {
    const batch = ghApi([`repos/${repo}/releases?per_page=100&page=${page}`]);
    releases.push(...batch);
    if (batch.length < 100) return releases;
  }
}

/** Returns the highest version of a published release in `releases`, or null. */
export function highestPublished(releases) {
  let highest = null;
  for (const release of releases) {
    const match = /^v(\d+\.\d+\.\d+)$/.exec(release.tag_name);
    if (release.draft || !match) continue;
    if (highest === null || compareVersions(match[1], highest) > 0) highest = match[1];
  }
  return highest;
}

/** Writes the release files `names` into `dir`. Draft release files need the API, not the download URL. */
export function downloadAssets(repo, release, names, dir) {
  mkdirSync(dir, { recursive: true });
  for (const name of names) {
    const asset = release.assets.find((item) => item.name === name);
    if (!asset) throw new Error(`release ${release.tag_name} has no ${name}`);
    const bytes = ghApi(["-H", "Accept: application/octet-stream", `repos/${repo}/releases/assets/${asset.id}`], {
      raw: true,
    });
    writeFileSync(join(dir, name), bytes);
  }
}

/** Uploads one file to a release. A file with the same name must not exist. */
export function uploadAsset(release, path, name) {
  const url = release.upload_url.replace(/\{.*\}$/, "");
  ghApi(["-X", "POST", "-H", "Content-Type: application/octet-stream", `${url}?name=${encodeURIComponent(name)}`], {
    input: path,
  });
}

/**
 * Signs the `manifest.json` in `dir`, checks the package with the public keys of `config`,
 * uploads `manifest.json.sig`, and publishes the draft release.
 * The release becomes the latest release only when no published release has a higher version.
 */
export function signAndPublish({ repo, release, releases, dir, key, config, dryRun }) {
  const publicKeys = config.publicKeys ?? [];
  if (publicKeys.length === 0) {
    throw new Error("runtime.config.json has no publicKeys; add the public key of the signing key first");
  }
  const manifestBytes = readFileSync(join(dir, FILES.manifest));
  const manifest = JSON.parse(manifestBytes.toString("utf8"));
  if (manifest.source_dirty) throw new Error("the package came from a work tree with changes; do not sign");
  writeFileSync(join(dir, FILES.signature), signBytes(manifestBytes, key));
  try {
    verifyPackage(dir, publicKeys, config);
  } catch (error) {
    throw new Error(`${error.message}. The signing key has the public key ${rawPublicKey(key)}`);
  }

  const highest = highestPublished(releases);
  const latest = highest === null || compareVersions(manifest.version, highest) > 0;
  if (dryRun) {
    console.log(`Dry run: sign and publish ${release.tag_name} (latest: ${latest})`);
    return;
  }
  const old = release.assets.find((item) => item.name === FILES.signature);
  if (old) ghApi(["-X", "DELETE", `repos/${repo}/releases/assets/${old.id}`]);
  uploadAsset(release, join(dir, FILES.signature), FILES.signature);
  ghApi([
    "-X",
    "PATCH",
    `repos/${repo}/releases/${release.id}`,
    "-F",
    "draft=false",
    "-f",
    `make_latest=${latest}`,
  ]);
  console.log(`Signed and published ${release.tag_name} with public key ${rawPublicKey(key)} (latest: ${latest})`);
}
