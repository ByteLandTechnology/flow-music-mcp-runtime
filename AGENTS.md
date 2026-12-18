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
- `runtime.config.json` gives the package name, the entry module, and the version file.

## Versions

- `ts/compat_version.ts` holds `COMPAT_VERSION` (`MAJOR.MINOR.PATCH`) and `COMPAT_API` (`MAJOR.MINOR`).
- Increase `COMPAT_VERSION` in each pull request that changes `ts/`. A push to `main` with a new version drafts the release `vX.Y.Z`. `flow-music-mcp` uses a package only when its version is higher than the active version.
- Increase the minor part of `COMPAT_API` when you add a method to `window.__flowMusicMcp`. Increase the major part when a method, its arguments, or its results change. A package with a different major part does not load in a `flow-music-mcp` binary.
- To withdraw a bad package, release a higher version with the previous code. Do not delete a published release.

## Signing and release

- Do not put a private key in this repository, in a workflow log, or in a release. `.gitignore` excludes `*.pem` and `*.key`.
- Make the key one time on the signing computer with `npm run keygen`. Put the printed public key into `PUBLIC_KEYS` in `src/compat.rs` of `flow-music-mcp`.
- Sign a draft release on the signing computer:
  1. `git fetch --tags && git checkout vX.Y.Z && npm ci`
  2. `npm run sign-release -- vX.Y.Z`
- `sign-release` builds the package on the signing computer and signs only when the release files are equal to that build.
- If the repository has the `COMPAT_SIGNING_KEY` secret, the CI workflow signs and publishes the release. This makes the release faster, but a person with access to the repository or to CI can then sign a package.

## Checks

- Run `npm run typecheck` and `npm run build` before each commit.
- The CI workflow copies `ts/` into the newest `flow-music-mcp` `main`, and runs `cargo xtask check` and `cargo build` there. This check finds line limits, forbidden code, and type errors.
- Verify a change on a signed-in page with `flow-music-mcp doctor` and the changed tools before you release a package for it. Follow `.claude/skills/flow-music-frontend-compat/SKILL.md` in `flow-music-mcp`.

## Commit messages

- Obey Conventional Commits. Use the scopes `runtime` (`ts/`), `scripts`, `ci`, and `docs`.
- Use no more than 72 characters on each line. Write the body as a flat list with `- ` before each item.
- Do not add attribution lines such as `Co-Authored-By` to commit messages or pull request text.
