# Upstream sync profile (Sable)

Operational facts for moving our Sable commits (the "tower") onto upstream
Sable, one upstream commit at a time.  This card holds
what is true on any machine; machine-specific facts (hosts, absolute
paths, caches, the toolchain image) live in `local.md` of the sync state
directory, next to the sync config.

## Remotes and refs

| Role | Ref |
|---|---|
| Upstream | `origin/main` (`git.sable.moe/SableClient/sable-next`), walked first-parent, one commit per step |
| Fork (ours, public) | `github/main` (`github.com/0k/sable`), force-pushed at each landing |
| Tower branch | `main`, the only work branch: no other branch, no other worktree |
| Sync branch | `sync/<stamp>` in the sync worktree, the only other branch allowed |
| Start tag | `sync/start-<stamp>` |
| Step refs | `refs/sync/sable/steps/<n>` (n = first-parent index after the fork point) |
| Landing tags | `land/sable/<NNN>`, backups `land-backup/<stamp>-main` |

Fork point of the first run: release `v26.12.1` (`feb221fd9`).

## What we ship from `main`

- **Web**: the 0k-charms `sable` charm builds upstream tag `v<version>`
  plus our commits exported as `upgrade/build/<version>/*.patch`
  (`git format-patch v<version>..main`), next to a copy of the recipe
  `Dockerfile` whose pinned tools follow upstream
  `packaging/docker/Dockerfile` of that tag.  `upgrade/build/build
  <version>` builds `sable-<version>-myc[.N]-web.tar.gz`; the charm unpacks
  it and reads its `index.html`, `config.json` and `csp.caddy`.
- **Android "Sable 0k"**: `packaging/0k/README.md` (versions
  `<release>-0k.N`, a GitHub release with the APKs).

This card and the other sync cards are `docs(sync)` commits touching only
`doc/references/`: the export to charm patches skips them.

So **landings happen at release tags**: the walk goes to upstream's tip,
but `main` lands on the step of the newest release tag reached
(`v<version>`, its step ref), never between releases.

## Tower

29 commits on `main` at the start (2026-12-09), 27 after tidying on the
sync branch (user decision 2026-12-09: the bottom-bar hover fix folded into
the compact bottom bar commit and, for the list header spacing, into the
list-actions commit; the composer edge fix folded into the 2.5rem bottom
bar commit; final tree unchanged): sign-in page, density and layout of
sidebar, member list, timeline, headers, bridged-chat leave/delete,
Android identity, build config and Android release.  Changesets for upstream's release tool are part of the commits
(`.changeset/*.md`).

## Toolchain and checks

Every build and check runs in a container whose tools are pinned like
upstream `packaging/docker/Dockerfile` (rust `rust-toolchain.toml`,
`wasm-bindgen-cli`, binaryen, node from `.mise/config.toml`, pnpm from
`packageManager`, playwright chromium of the lockfile), at the lowest CPU
priority with a 16 GB memory cap.  When upstream moves one of these pins,
rebuild the image (the step that does it fails its check otherwise).

The WebAssembly bindings (`src/generated/wasm/`, untracked) come from the
Rust crates: `pnpm wasm:dev` rebuilds them when `crates/`, `Cargo.*`,
`rust-toolchain.toml` or `.cargo/` change (prepare rule).
`src/generated/protocol.ts` is generated from `sable-core`
(`cargo run -p sable-core --example generate-types --features typegen`);
on a conflict there, regenerate it, never merge it by hand.
`src/generated/settings-changes.json` is upstream's release-notes data for
settings, generated from the settings registry and the release tags: on a
conflict, take either side and run `node scripts/generate/settings-changes.mjs`
(needs the release tags, so git must work where it runs); the tower's
setting then sits under `upcoming` or the release that now holds it.

| Tier | When (regex on the upstream commit's paths) | Content | Measured (2026-12-09) |
|---|---|---|---|
| prepare | always | `pnpm install` if manifests changed; `pnpm wasm:dev` if Rust changed | 6 s / ~3 min cold, ~8 s warm |
| 0 | anything else (docs, CI, e2e specs, electron, tauri, other crates' docs) | none | — |
| 1 | other front-end code (`src/`, `electron/src/`, `tests/`) | `pnpm check` (svelte-check + tsc) | 27 s |
| 2 front | files and areas the tower edits (sidebar, room, composer, login, settings, config, ui primitives, locales, schemas, dependencies, Android build script) | tier 1 + vitest on every test file the tower adds or changes (all projects, browser included) | ~50 s |
| 2 core | `crates/`, `Cargo.*`, `protocol.ts` | tier 2 front + `cargo nextest run -p sable-core` + `generate-types --check` | ~2 min warm (8.5 min cold); its Rust part alone, 2026-12-11: 43 s warm, as with `cargo test` (1977 tests in 40 s), 5.7 min when the crates of the workspace are rebuilt on built dependencies |
| 3 | every ~40 steps, at each release-tag step, after semantic resolutions, before landing | tier 2 core + full vitest (failures compared with `upstream-self-breaks.txt`) + the charm's web archive built from the walked tower | ~3 min + ~5 min archive |
| landing | before asking to land | tier 3 + archive published, deployed and tested on the test host (charm `tests/http-checks`, `tests/browser-e2e`) | not measured yet |

Never `pnpm test:e2e` per step (Playwright against a dev server, slow);
the charm's browser test on the test host covers the shipped build.

The Rust tests of the core tier run with `cargo nextest run`, as the
native tests do in upstream's CI, at the `cargo-nextest` version its
`rust-quality` workflow pins: one more pin of the container, where it is
installed prebuilt.  nextest gives each test a process of its own;
`cargo test` runs the tests of a crate as threads of one process, where a
test that sets process-wide state breaks its neighbours at random (the
cold push tests of `sable-core` failed that way).  Upstream writes these
tests for nextest, so a red `cargo test` run says nothing about the tower.
nextest runs no doctests: `sable-core` has none.  A failing run lists
every test that failed, not only the first (`--no-fail-fast`).

## Upstream self-breaks

`upstream-self-breaks.txt` (sync state directory) lists vitest failures
reproduced on pure upstream, each with its healer.  At `v26.12.1`, 20
tests in 10 files fail on pure upstream in the toolchain container
(composer maths/property tests, room page join flows, user link card,
widgets, attachments tabs, media image fit, notification modes, room
header toggles); candidates for their healers are in the walk
(`76e86af8b`, `109c52055`, `6e8c7fbfc`, `4d144dd20`, `bb099ac9b`).  All 20 pass
at `v26.12.2` (tier 3 of step 89): healed in steps 28-33.

| Steps | Commit | What | Healed by |
|---|---|---|---|
| 41-51 | `3c4347552` (npm deps, Storybook 11) | `@storybook/addon-svelte-csf` still installed: vitest dies loading the storybook projects, every vitest run fails | `6bdceaebb` (step 52); steps 42-51 walked with svelte-check only, tier 2 front at 52 |

## Expected breaking points (survey 2026-12-09, 153 steps to `be93339a5`)

49 of the 153 commits touch files the tower edits.  Known from an earlier
rebase of 24 tower commits onto upstream of 2026-12-06:

| Step | Commit | What | Tower hit |
|---|---|---|---|
| 5 | `6a4f2445f` | sort rooms from the collapsed sidebar menu; a sidebar test sizes a width of 50 px | walked: test width 3.125rem, folded into the rem commit |
| 6 | `a3e6863f9` | rooms sorted per space: the sort button gets `spaceId` (`protocol.rs`) | walked: auto-resolved |
| 7 | `57e93bff6` | sections collapsed across reloads: `toggleCategory` renamed `toggleSection` | walked clean |
| 68 | `a65a087ab` | collapsed space header: the menu label becomes `menuLabel` | list header |
| 82 | `fe34616b5` | upstream creates `RoomHeader.browser.test.ts` (the tower creates it too) | panel headers |
| 89, 145 | release merges `v26.12.2`, `v26.12.3` | `settings-changes.json` entries move under the release | colour names setting |
| 19, 75, 78, 108, 118, 132, 133, 141 | | `protocol.rs` / `protocol.ts` additions | regenerate `protocol.ts` |
| 141 | `5d07dd459` | redacting a redaction touches `subscriptions.rs` | member sort by last seen (presence) |

Release tags in the range: `v26.12.2` (step 89), `v26.12.3` (step 145).

## Landing

Landing moves `main` (the shared checkout, other sessions working in it:
carry their commits and uncommitted work as `landing.md` says, never
stash or reset) to the tower on the newest release-tag step.  Asked with
the question tool, each separately, with the facts needed:

1. the landing itself (move `main`);
2. committing the charm recipe `upgrade/build/<version>/` (patches,
   `Dockerfile` pins, `release`) in 0k-charms;
3. deploying the production hosts (their vhosts carry the CSP hash by
   hand: see the charm's notes);
4. the Android release;
5. pushing to GitHub: `main` with `--force-with-lease`, plus the landing
   and backup tags so that every previous version stays reachable.

Done WITHOUT asking: walking, checks, tier 3, building the patched web
archive, publishing it to the downloads directory, deploying and testing
it on the test host (the operator's compose rules apply to every compose
command).

Android update check (decision 2026-12-09): the app will read GitHub's
latest release (`api.github.com/repos/0k/sable/releases/latest`,
`tag_name`) instead of `latest.json`, a change made on `main` by other
work, never in the sync worktree.  Before the first Android release after
it: check it is on `main`, announce that release one last time in
`latest.json` on branch `update-manifest` (phones on `0k.6` read it), then
propose deleting that branch.

## Commits made by the sync

Upstream's conventions: Conventional Commits (`feat(scope): …`,
`docs(sync): …` for cards) with a DCO `Signed-off-by` (`git commit -s`).
Cards are `docs(sync)` commits at the top of the tower.

## Session handoff

Standing user request (2026-12-09): a weekly task starts a run every
Monday 04:00 UTC.  Within a run, when the context grows large, the run
writes the next session's prompt to `next-session-prompt.md` in the sync
state directory and starts that session itself at once (how: `local.md`).
When caught up (nothing to walk, nothing to land), it starts nothing: the
weekly task starts the next run.

## Shipped paths

Everything the web build reads: `src/`, `static/`, `crates/`,
`Cargo.*`, `package.json`, `pnpm-lock.yaml`, `pnpm-workspace.yaml`,
`patches/`, `vite.config.ts`, `svelte.config.js`, `scripts/build/`,
`packaging/0k/`, `src-tauri/` (Android).  Not shipped: `docs/`,
`tests/e2e/`, `.forgejo/`, `electron/` (we ship no desktop build),
storybook.

## History

- 2026-12-09 Phase 0: profile, toolchain container, checks measured,
  survey of the 153 pending commits, tower tidied 29 -> 27.
- 2026-12-09 steps 1-89 (to `v26.12.2`): stops at 5 (tests appended at
  the same end; upstream test width 50px -> 3.125rem folded into the rem
  commit), 23 and 60 (`settings-changes.json` regenerated), 68 (`menuLabel`
  into the tower's header markup), 82 (`RoomHeader.browser.test.ts` add/add);
  upstream self-break 41-51 (Storybook 11).  Tier 3 at 89: full vitest
  9256 passed, web archive built (27 patches).
