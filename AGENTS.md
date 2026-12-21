# AGENTS.md: rules for this repository

These rules apply to all persons and agents that change this repository.

## Purpose

- This repository holds the browser runtime of `flow-music-mcp` (`window.__flowMusicMcp`) and releases it as signed packages.
- `flow-music-mcp` downloads the newest package, checks its Ed25519 signature with a public key in the binary, and uses it in place of its built-in runtime. Thus a change of the Google Flow Music internal API can get a fix without a new `flow-music-mcp` release.
- This repository is the source of `ts/`. The `ts/` directory of `flow-music-mcp` is a copy that `npm run sync-host` writes before a `flow-music-mcp` release.

## Writing

- Use ASD-STE100 Simplified Technical English for all English text, code comments, and commit messages.
- Use the user's language for direct communication with the user.

## Layout

- Keep all browser TypeScript modules flat in `ts/` with no subdirectories. The rules of the `flow-music-mcp` `AGENTS.md` for `ts/` apply here too: license header, 800 code lines for each file, LF line endings, and documentation comments.
- Keep the release tools in `scripts/`. They use only Node.js built-in modules.
- `runtime.config.json` gives the package name, the entry module, the version file, and `publicKeys` (the Base64 Ed25519 public keys that the release scripts accept).

## Versions

- `ts/compat_version.ts` holds `COMPAT_VERSION` (`MAJOR.MINOR.PATCH`) and `COMPAT_API` (`MAJOR.MINOR`).
- release-please manages `COMPAT_VERSION`, the `version` in `package.json`, and `CHANGELOG.md`. Do not change them by hand. `release-please-config.json` and `.release-please-manifest.json` hold its settings and the current version.
- Give each change to the package (`runtime.js` or the manifest) a commit type that makes a release: `fix` (patch), `feat` (minor), `perf`, `revert`, or `deps`. Add `!` for a breaking change (major). The CI check `npm run check-changes` fails if no commit of a pull request has such a type.
- Merge the release pull request of release-please to release the version `vX.Y.Z`. `flow-music-mcp` uses a package only when its version is higher than the active version.
- Increase the minor part of `COMPAT_API` when you add a method to `window.__flowMusicMcp`. Increase the major part when a method, its arguments, or its results change. A package with a different major part does not load in a `flow-music-mcp` binary.
- To withdraw a bad package, release a higher version with the previous code. Do not delete a published release.

## Interface

- `flow-music-mcp` 1.7.0 and later call `checkAuth`, `musicJobStep`, `musicQuery`, `musicDoctor`, and the binary transfer methods. `flow-music-mcp` 1.6.0 calls `api`, `readStream`, `upload`, `probeRoutes`, and `uuidV5`. Keep all these methods while a supported host calls them.
- Each result of `musicJobStep`, `musicQuery`, and `musicDoctor` has `schema: 1` (`SCHEMA` in `ts/music_protocol.ts`). Add new result fields, but do not rename or remove a field. Such a change needs a new `SCHEMA` and a host release.
- The host gives the job state of `musicJobStep` back without reading it. A new runtime must continue a job from the state of the previous runtime (`v: 1`), or fail with `bad_state` and `sent: false`.
- Set `submits_next: true` on each step result whose next step can start work on the site. Set `sent: false` on an error only when the request did not reach the site. The host never repeats a submit step after an error with `sent` not `false`, because the site can charge credits two times.
- Keep each API route in `API_ROUTES` in `ts/contract.ts`. Write other strings that start with `/` as template literals or without the `/`, because the route check of the host reads quoted strings that start with `/`.

## Signing and release

- Do not put a private key in this repository, in a workflow log, or in a release. `.gitignore` excludes `*.pem` and `*.key`.
- Make the key one time on the signing computer with `npm run keygen`. Put the printed public key into `publicKeys` in `runtime.config.json` and into `PUBLIC_KEYS` in `src/compat.rs` of `flow-music-mcp`.
- Signature: put the full PEM text of the private key into the repository secret `RUNTIME_SIGNING_KEY`, for example with `gh secret set RUNTIME_SIGNING_KEY < ~/.flow-runtime/signing-key.pem`. Then the CI workflow signs and publishes each release that release-please makes (`npm run release`). It does not publish when the signature does not agree with `publicKeys`. A person with write access to the repository or to its workflows can then sign a package, so keep the write access small.
- If the secret does not exist, the release stays a draft. To publish it, add the secret and run the CI workflow manually on `main`, or sign it on the signing computer:
  1. `git fetch --tags && git checkout vX.Y.Z && npm ci`
  2. `npm run sign-release -- vX.Y.Z`
- `sign-release` builds the package on the signing computer and signs only when the release files are equal to that build.
- A release becomes the latest release only when no published release has a higher version.

## Checks

- Run `npm run typecheck` and `npm run build` before each commit.
- The CI workflow copies `ts/` into the newest `flow-music-mcp` `main`, and runs `cargo xtask check` and `cargo build` there. This check finds line limits, forbidden code, and type errors.
- Verify a change on a signed-in page with `flow-music-mcp doctor` and the changed tools before you release a package for it. Follow `.claude/skills/flow-music-frontend-compat/SKILL.md` in `flow-music-mcp`.

## Commit messages

- Obey Conventional Commits. Use the scopes `runtime` (`ts/`), `scripts`, `ci`, and `docs`.
- Use no more than 72 characters on each line. Write the body as a flat list with `- ` before each item.
- Do not add attribution lines such as `Co-Authored-By` to commit messages or pull request text.
