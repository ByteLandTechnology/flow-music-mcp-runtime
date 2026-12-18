// Copyright 2026 ByteLand Technology Limited
// SPDX-License-Identifier: MIT

// Makes an Ed25519 signing key. Usage: node scripts/keygen.mjs [PATH]
// The default path is ~/.flow-runtime/signing-key.pem. The script does not replace a file.
// Keep the private key on this computer. Give only the printed public key to the Rust programs.

import { generateKeyPairSync } from "node:crypto";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { rawPublicKey } from "./lib.mjs";

const path = process.argv[2] ?? join(homedir(), ".flow-runtime", "signing-key.pem");
if (existsSync(path)) {
  console.error(`${path} exists. The script does not replace a key.`);
  process.exit(1);
}
const { privateKey } = generateKeyPairSync("ed25519");
mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
writeFileSync(path, privateKey.export({ format: "pem", type: "pkcs8" }), { mode: 0o600, flag: "wx" });
console.log(`Private key: ${path} (keep it secret, and make a backup copy offline)`);
console.log(`Public key: ${rawPublicKey(privateKey)}`);
