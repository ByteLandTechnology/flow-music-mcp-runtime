// Copyright 2026 ByteLand Technology Limited
// SPDX-License-Identifier: MIT

// Shared functions of the build, sign, and verify scripts.

import { createHash, createPrivateKey, createPublicKey, sign, verify } from "node:crypto";
import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

/** Root directory of this repository. */
export const ROOT = resolve(fileURLToPath(new URL("..", import.meta.url)));

/** Output directory of a build. */
export const DIST = join(ROOT, "dist");

/** File names of a package. The Rust programs use the same names. */
export const FILES = {
  manifest: "manifest.json",
  signature: "manifest.json.sig",
  runtime: "runtime.js",
};

/** Manifest format version that the Rust programs read. */
export const MANIFEST_FORMAT = 1;

/** Reads `runtime.config.json`. */
export function readConfig() {
  return JSON.parse(readFileSync(join(ROOT, "runtime.config.json"), "utf8"));
}

/** Reads one `export const NAME = "value";` string from the version file. */
function readConstant(source, name, file) {
  const match = source.match(new RegExp(`export const ${name} = "([0-9.]+)";`));
  if (!match) throw new Error(`${file}: missing export const ${name} = "..."`);
  return match[1];
}

/** Reads the package version and the interface version from the version file. */
export function readVersions(config) {
  const file = join(ROOT, config.versionFile);
  const source = readFileSync(file, "utf8");
  return {
    version: readConstant(source, "COMPAT_VERSION", config.versionFile),
    api: readConstant(source, "COMPAT_API", config.versionFile),
  };
}

/**
 * Reads the verified Google Flow build labels from `ts/frontend_*.ts`.
 * This function uses the same rules as `build.rs` in flow-mcp.
 */
export function readVerifiedBuilds() {
  const entryStart = '["boq_labs-ai-sandbox-frontend_';
  const entryType = ": FrontendBuildEntry =";
  const labels = new Set();
  const names = readdirSync(join(ROOT, "ts"))
    .filter((name) => name.startsWith("frontend_") && name.endsWith(".ts"))
    .sort();
  for (const name of names) {
    const source = readFileSync(join(ROOT, "ts", name), "utf8");
    let found = 0;
    let at = source.indexOf(entryStart);
    while (at >= 0) {
      const start = at + 2;
      const end = source.indexOf('"', start);
      if (end < 0) break;
      labels.add(source.slice(start, end));
      found += 1;
      at = source.indexOf(entryStart, end);
    }
    const entries = source.split(entryType).length - 1;
    if (found !== entries) {
      throw new Error(`ts/${name}: found ${found} build labels for ${entries} FrontendBuildEntry constants`);
    }
  }
  if (labels.size === 0) throw new Error("no verified Flow build labels found in ts/");
  return [...labels].sort();
}

/** Bundles the entry module with the same esbuild options as `build.rs` and returns the bundle bytes. */
export function bundle(config, outfile) {
  const esbuild = join(ROOT, "node_modules", ".bin", process.platform === "win32" ? "esbuild.cmd" : "esbuild");
  if (!existsSync(esbuild)) throw new Error("missing esbuild; run `npm ci` first");
  execFileSync(
    esbuild,
    [
      config.entry,
      "--bundle",
      "--format=iife",
      "--platform=browser",
      "--target=es2022",
      "--charset=utf8",
      `--outfile=${outfile}`,
    ],
    { cwd: ROOT, stdio: ["ignore", "ignore", "inherit"] },
  );
  return readFileSync(outfile);
}

/** Returns the lower-case hexadecimal SHA-256 digest of `bytes`. */
export function sha256(bytes) {
  return createHash("sha256").update(bytes).digest("hex");
}

/** Returns the Git commit of the work tree, or null outside Git. */
export function gitCommit() {
  try {
    return execFileSync("git", ["rev-parse", "HEAD"], { cwd: ROOT, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
  } catch {
    return null;
  }
}

/** Returns true when the Git work tree has changes. */
export function gitDirty() {
  try {
    return execFileSync("git", ["status", "--porcelain"], { cwd: ROOT, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim() !== "";
  } catch {
    return true;
  }
}

/** Returns the Base64 raw Ed25519 public key (32 bytes) of a key object. */
export function rawPublicKey(key) {
  const jwk = createPublicKey(key).export({ format: "jwk" });
  return Buffer.from(jwk.x, "base64url").toString("base64");
}

/** Reads a PEM private key from the `--key` path or from the `COMPAT_SIGNING_KEY` environment variable. */
export function loadPrivateKey(path) {
  const pem = path ? readFileSync(path, "utf8") : process.env.COMPAT_SIGNING_KEY;
  if (!pem) throw new Error("give --key PATH or set COMPAT_SIGNING_KEY");
  const key = createPrivateKey(pem);
  if (key.asymmetricKeyType !== "ed25519") throw new Error("the signing key is not an Ed25519 key");
  return key;
}

/** Returns the Base64 Ed25519 signature of `bytes`, with a final newline. */
export function signBytes(bytes, privateKey) {
  return `${sign(null, bytes, privateKey).toString("base64")}\n`;
}

/** Checks a package directory. Throws an error when a check fails, and returns the manifest. */
export function verifyPackage(dir, publicKeys, config) {
  const manifestBytes = readFileSync(join(dir, FILES.manifest));
  const signature = Buffer.from(readFileSync(join(dir, FILES.signature), "utf8").trim(), "base64");
  const runtime = readFileSync(join(dir, FILES.runtime));
  const signed = publicKeys.some((raw) => {
    const key = createPublicKey({
      key: { kty: "OKP", crv: "Ed25519", x: Buffer.from(raw, "base64").toString("base64url") },
      format: "jwk",
    });
    return verify(null, manifestBytes, key, signature);
  });
  if (!signed) throw new Error("the signature does not agree with a given public key");
  const manifest = JSON.parse(manifestBytes.toString("utf8"));
  if (manifest.format !== MANIFEST_FORMAT) throw new Error(`manifest format ${manifest.format} is not ${MANIFEST_FORMAT}`);
  if (manifest.package !== config.package) throw new Error(`package ${manifest.package} is not ${config.package}`);
  if (manifest.runtime_size !== runtime.length) throw new Error("runtime size does not agree with the manifest");
  if (manifest.runtime_sha256 !== sha256(runtime)) throw new Error("runtime digest does not agree with the manifest");
  return manifest;
}
