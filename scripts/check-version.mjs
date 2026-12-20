// Copyright 2026 ByteLand Technology Limited
// SPDX-License-Identifier: MIT

// Makes sure that a change to the package increases COMPAT_VERSION.
// Usage: node scripts/check-version.mjs BASE_COMMIT
//
// The script builds the package of BASE_COMMIT in a temporary Git work tree and compares it with
// dist/ of this work tree. Run `npm run build` first. If runtime.js or the manifest changed,
// the version of this work tree must be higher than the base version.

import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DIST, FILES, ROOT, compareVersions, packageDifferences } from "./lib.mjs";

const base = process.argv[2];
if (!base) {
  console.error("Usage: node scripts/check-version.mjs BASE_COMMIT");
  process.exit(2);
}
if (!existsSync(join(DIST, FILES.manifest))) throw new Error("dist/ has no package; run `npm run build` first");

const tree = join(mkdtempSync(join(tmpdir(), "runtime-base-")), "tree");
const git = (args) => execFileSync("git", args, { cwd: ROOT, stdio: ["ignore", "ignore", "inherit"] });
git(["worktree", "add", "--detach", tree, base]);
try {
  if (!existsSync(join(tree, "scripts", "build.mjs"))) {
    console.log(`${base} has no build script. No check.`);
    process.exit(0);
  }
  execFileSync("npm", ["ci", "--no-audit", "--no-fund"], { cwd: tree, stdio: ["ignore", "ignore", "inherit"] });
  execFileSync("node", [join(tree, "scripts", "build.mjs")], { cwd: tree, stdio: "inherit" });

  const baseDist = join(tree, "dist");
  const read = (dir) => JSON.parse(readFileSync(join(dir, FILES.manifest), "utf8")).version;
  const [before, after] = [read(baseDist), read(DIST)];
  const changes = packageDifferences(baseDist, DIST).filter((item) => item !== "manifest field version");
  if (changes.length === 0) {
    console.log(`The package did not change (${before} -> ${after}).`);
  } else if (compareVersions(after, before) > 0) {
    console.log(`The package changed (${changes.join(", ")}) and the version increased: ${before} -> ${after}.`);
  } else {
    console.error(
      `::error::The package changed (${changes.join(", ")}), but COMPAT_VERSION did not increase ` +
        `(${before} -> ${after}). Increase COMPAT_VERSION in ts/compat_version.ts.`,
    );
    process.exitCode = 1;
  }
} finally {
  git(["worktree", "remove", "--force", tree]);
  rmSync(join(tree, ".."), { recursive: true, force: true });
}
