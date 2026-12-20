// Copyright 2026 ByteLand Technology Limited
// SPDX-License-Identifier: MIT

// Checks a pull request for release-please.
// Usage: node scripts/check-changes.mjs BASE_COMMIT HEAD_COMMIT
//
// - The pull request must not change COMPAT_VERSION. release-please changes it in its release pull request.
// - If the package (runtime.js or the manifest) changed, a commit in BASE_COMMIT..HEAD_COMMIT must have a
//   type that makes a release: feat, fix, perf, revert, deps, or a breaking change (`!` or BREAKING CHANGE).
//   Otherwise release-please does not release the change.
//
// The script builds the package of BASE_COMMIT in a temporary Git work tree and compares it with
// dist/ of this work tree. Run `npm run build` first.

import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DIST, FILES, ROOT, packageDifferences } from "./lib.mjs";

/** Commit types that make release-please release a new version. */
const RELEASE_TYPE = /^(feat|fix|perf|revert|deps)(\([^)]*\))?!?: |^[a-z]+(\([^)]*\))?!: /;

const [base, headCommit] = process.argv.slice(2);
if (!base || !headCommit) {
  console.error("Usage: node scripts/check-changes.mjs BASE_COMMIT HEAD_COMMIT");
  process.exit(2);
}
if (!existsSync(join(DIST, FILES.manifest))) throw new Error("dist/ has no package; run `npm run build` first");

const git = (args) => execFileSync("git", args, { cwd: ROOT, encoding: "utf8", stdio: ["ignore", "pipe", "inherit"] });
const messages = git(["log", "--format=%B%x00", `${base}..${headCommit}`])
  .split("\0")
  .map((text) => text.trim())
  .filter(Boolean);
const releasing = messages.filter((text) => RELEASE_TYPE.test(text) || /^BREAKING[ -]CHANGE: /m.test(text));

const tree = join(mkdtempSync(join(tmpdir(), "runtime-base-")), "tree");
git(["worktree", "add", "--detach", "--quiet", tree, base]);
try {
  if (!existsSync(join(tree, "scripts", "build.mjs"))) {
    console.log(`${base} has no build script. No check.`);
    process.exit(0);
  }
  execFileSync("npm", ["ci", "--no-audit", "--no-fund"], { cwd: tree, stdio: ["ignore", "ignore", "inherit"] });
  execFileSync("node", [join(tree, "scripts", "build.mjs")], { cwd: tree, stdio: "inherit" });

  const baseDist = join(tree, "dist");
  const version = (dir) => JSON.parse(readFileSync(join(dir, FILES.manifest), "utf8")).version;
  const errors = [];
  if (version(baseDist) !== version(DIST)) {
    errors.push(
      `COMPAT_VERSION changed (${version(baseDist)} -> ${version(DIST)}). ` +
        "Do not change it by hand; release-please changes it in its release pull request.",
    );
  }
  const changes = packageDifferences(baseDist, DIST).filter((item) => item !== "manifest field version");
  if (changes.length === 0) {
    console.log("The package did not change.");
  } else if (releasing.length > 0) {
    console.log(`The package changed (${changes.join(", ")}). Release commit: ${releasing[0].split("\n")[0]}`);
  } else {
    errors.push(
      `The package changed (${changes.join(", ")}), but no commit has the type feat, fix, perf, revert, or deps. ` +
        "release-please releases only these commit types. Use one of them for the change.",
    );
  }
  for (const error of errors) console.error(`::error::${error}`);
  if (errors.length > 0) process.exitCode = 1;
} finally {
  git(["worktree", "remove", "--force", tree]);
  rmSync(join(tree, ".."), { recursive: true, force: true });
}
