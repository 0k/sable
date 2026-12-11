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

**Every run lands** (user decision 2026-12-14, replacing the rule of
2026-12-09 that landed only on release-tag steps): `main` moves to the
walked tip, between releases too.  What ships is made at the release step
of the walk, from the tower on that tag, not from `main`: the charm
recipe (`make-recipe.sh <version>` with the worktree on that step, inside
`tier3.sh <version>`) and the Android release.  So a walk that reaches a
release tag stops on its step for that tier 3 before going on.

## Integration contract

What consumes `main`, what each consumer relies on, and the upstream
paths whose change must be read as "the consumer may have to follow"
(read from the consumers' own files, 2026-12-10):

| Consumer | Relies on | Upstream paths to watch |
|---|---|---|
| charm build recipe | upstream's build steps and pinned tools: `pnpm install --frozen-lockfile --ignore-scripts`, `pnpm wasm:build`, `pnpm exec vite build` with `VITE_APP_VERSION`, `SABLE_BUILD_FLAVOR`, `SABLE_FOSS` | `packaging/docker/Dockerfile`, `.mise/config.toml`, `rust-toolchain.toml`, `package.json` (`packageManager`), the web build of `.forgejo/workflows/tauri-build.yml`, `scripts/build/build-wasm.mjs` |
| charm install | the archive layout: the site at the top level, `index.html`, `config.json`, `csp.caddy` (one `header Content-Security-Policy "…"` line allowing the inline script by its hash), `_app/version.json`, `_app/immutable/` | `scripts/build/csp.mjs`, `vite.config.ts`, `svelte.config.js`, `static/config.json`, `src/app.html` |
| charm web server rules | they reproduce upstream's Caddy rules (file, `<path>.html`, `<path>/index.html`, then `/index.html`; `/_app/` served as it is; cache headers) | `packaging/docker/Caddyfile` |
| charm `config.json` layers | keys it writes: `homeserverList`, `defaultHomeserver`, `allowCustomHomeservers`, `settingsDefaults`, and the deployments' own (`hideCommunityLinks`, `links`) | `src/lib/config/`, `static/config.schema.json` |
| charm `tests/unread-e2e` | classes and texts of the room list, unread badges, thread lines and thread list | `src/lib/features/sidebar/`, `src/lib/features/room/timeline/`, `src/lib/ui/primitives/` (unread badge) |
| charm `tests/browser-e2e` | the sign-in page (`#username`, `#password`, the "Sign in with password" button), the `/rooms/<id>` route, calls | `src/lib/features/auth/login/`, `src/routes/`, `src/lib/features/call/` |
| Android build | `scripts/build/android.mjs`, `SABLE_ANDROID_APPLICATION_ID`, `SABLE_ANDROID_APP_NAME`, `links.updateManifest`; the launcher shortcuts' `resValue shortcut_target_package` (upstream `2b41e0934`, step 351) must stay after our application-ID override in `app/build.gradle.kts`, so they open our app | `scripts/build/android*`, `src-tauri/gen/android/`, `src/lib/platform/updates.ts` |

The integration suite is the charm's: its HTTP checks and local upgrade
test on the built archive, its browser tests on the test host (tier 3 and
landing below).  Steps 1-176: the only changes under these build and
serving paths are the Rust version of `packaging/docker/Dockerfile`
(1.100.0 to 1.100.1, step 94), followed by the recipe, and at step 174
(`ac0b625e0`) a clearer error in `scripts/build/build-wasm.mjs` when
`wasm-bindgen` is missing (same requirement: the CLI on `PATH` at the
version of `Cargo.lock`) plus hook files in the `setup` task of
`.mise/config.toml` (no tool pin moved): nothing for the recipe to follow.

## Tower

29 commits on `main` at the start (2026-12-09), 27 after tidying on the
sync branch (user decision 2026-12-09: the bottom-bar hover fix folded into
the compact bottom bar commit and, for the list header spacing, into the
list-actions commit; the composer edge fix folded into the 2.5rem bottom
bar commit; final tree unchanged): sign-in page, density and layout of
sidebar, member list, timeline, headers, bridged-chat leave/delete,
Android identity, build config and Android release.  Two commits made on
`main` during the first walk joined at landing 001 (read room names
dimmed, thread replies counted as unread): 29 commits, plus this card.
Landing 002 (2026-12-14) carried what `main` had gained since: the colour
names commit as tidied on `main` (two test fixups folded into it, setting
on by default, reworded), and 14 commits (13, plus the `docs(sync)` card
on `cargo nextest`): 42 commits, plus two cards.
Landing 003 (2026-12-23, upstream step 510) carried 30 commits made on
`main` since (8 of them fixups, folded) and four tower commits tidied on
`main` (theme, thread replies, settings levels, busy-machine tests): 66
commits, cards included.
Landing 004 (2026-12-28, upstream step 548, after `v26.12.5`) carried the
two commits made on `main` since: an `amend!` of the space home commit,
folded into it, and the wide banner test fix: 67 commits, cards included.

`README.md` is ours (the Sable 0k presentation): at every upstream edit
of it, keep the tower's version whole.

### Decisions on tower commits (2026-12-21 to 2026-12-23)

- Step 230 (`3396587f8`, `nameColorsEverywhere`): the setting is gated by
  our "Colour names" switch and filed as advanced in our policy.
- Step 255 (`e19396b8a`, thread discovery moved into a core view): the
  unread-threads fix of the sidebar is ported onto upstream's new file.
- Step 302-304 (`ec2035dd2`, every RPC result field required): the
  thread-replies commit always sends `corrected_read_marker` and
  `thread_unread` (null when absent).
- Step 398 (`0db1683ff`): upstream fixes the account-switch test as our
  busy-machine commit did: that part of our commit is dropped.
- Step 409 (`2d0543e3e`, a plus on partial counts): the plus followed the
  main timeline only; step 495 (`116607761`) removes the plus upstream, and
  our part of it went with it.
- Step 364 (`bd303629f`, thumbnails cached under one key, looked up under
  another): carried a fix until upstream fixed it; upstream did at step 486
  (`0bffa6ff6`), so no fix commit was needed.
- Step 391 (`30d4ac6d5`, no alert for state events, knocks included):
  upstream policy, followed; its own test was healed at step 474
  (`8df1711b2`).
- Step 445 (`843259ce9`, automatic back-pagination for every syncing
  client): our "Count the mentions missed while away" setting became
  redundant; the commit keeps only the re-count after a limited sync,
  always on ("feat(core): count the mentions a sync left out").
- Landing 003, space home (`11cd5d892` on `main`): the whole row of a
  joined room opens it, but the topic keeps upstream's dialog (full topic,
  openable room avatar, address, members, join rule); the space's name
  and topic sit beside its avatar, which still overlaps the banner.
- Landing 003, Privacy page: upstream's streamer mode and app lock keep
  the normal view, so the page stays listed without advanced settings.
- Landing 003, jump-to-latest button: keeps upstream's overlay surface
  colour; only the unread banner and the timeline foot take the
  conversation colour of the theme commit.

### Adaptations made during the run of 2026-12-28 (no user decision needed)

- Step 511 (`463d8a522`, the bottom bar wraps at large text): our compact
  bar keeps its column gaps (`space-100` between the bar's groups,
  `space-150` between its buttons) and takes upstream's wrapping and row
  gap (`space-200`); its test reads `columnGap`.
- Step 533 (`f838fd55e`, "New chat" removed from the + menu as a
  duplicate of "Find or join"): removed too from the collapsed list's
  menu, which our list-actions commit keeps; the header menu has one
  find-or-join item (named "New chat" in the direct messages) and keeps it.
- Step 538 (`6dde5f69c`): the leave dialog's new function `leave()` met
  our derived labels of the same name, renamed `leaveAction`; upstream's
  `parsePronouns` became `pronounSets`.
- Step 545 (`cf597d2ad`): the bridge lookups of our bridged-chat commit
  read state events with upstream's `lenient::state_json`.
Changesets for upstream's release tool are part of the commits
(`.changeset/*.md`).

## Toolchain and checks

Every build and check runs in a container whose tools are pinned like
upstream `packaging/docker/Dockerfile` (rust `rust-toolchain.toml`,
`wasm-bindgen-cli`, binaryen, node from `.mise/config.toml`, pnpm from
`packageManager`, playwright chromium of the lockfile), at the lowest CPU
priority with a 16 GB memory cap.  The image is tagged by those pins and
built on first use, so a step that moves a pin gets its own image.

The WebAssembly bindings (`src/generated/wasm/`, untracked) come from the
Rust crates: `pnpm wasm:dev` rebuilds them when `crates/`, `Cargo.*`,
`rust-toolchain.toml` or `.cargo/` change (prepare rule).
`src/generated/protocol.ts` is generated from `sable-core`
(`cargo run -p sable-core --example generate-types --features typegen`,
`-- --check` to compare); on a conflict there, regenerate it, never merge
it by hand.
`src/generated/settings-changes.json` is upstream's release-notes data for
settings, generated from the settings registry and the release tags: on a
conflict, take either side and run `node scripts/generate/settings-changes.mjs`
(needs the release tags, so git must work where it runs); the tower's
setting then sits under `upcoming`.  At a release merge upstream moves
`upcoming` under the new tag, the tower's setting with it: regenerate
again (upstream CI runs the generator with `--check`, and so does tier 1).
That regeneration belongs to each tower commit that adds a setting, not
to one of them: an interactive rebase onto the walked base with an `exec`
after each such commit (regenerate, amend that file), regenerating the
file again at each conflict on it (done at step 544 for `v26.12.4`; the
tree differs only by that file).

| Tier | When (regex on the upstream commit's paths) | Content | Measured (2026-12-09) |
|---|---|---|---|
| prepare | always | `pnpm install` if manifests changed; `pnpm wasm:dev` if Rust changed | 6 s / ~3 min cold, ~8 s warm |
| 0 | anything else (docs, CI, e2e specs, electron, tauri, other crates' docs) | none | — |
| 1 | other front-end code (`src/`, `electron/src/`, `tests/`) | `pnpm check` (svelte-check + tsc) + `settings-changes.mjs --check` | 27 s |
| 2 front | files and areas the tower edits (sidebar, room, composer, login, settings, config, ui primitives, locales, schemas, dependencies, Android build script) | tier 1 + vitest on every test file the tower adds or changes (all projects, browser included) | ~50 s |
| 2 core | `crates/`, `Cargo.*`, `protocol.ts` | tier 2 front + `cargo nextest run -p sable-core` + `generate-types --check` | ~2 min warm (8.5 min cold); its Rust part alone, 2026-12-11: 43 s warm, as with `cargo test` (1977 tests in 40 s), 5.7 min when the crates of the workspace are rebuilt on built dependencies |
| 3 | every ~40 steps, at each release-tag step, after semantic resolutions, before landing | tier 2 core + full vitest (failures compared with `upstream-self-breaks.txt`) + at a release tag the charm's web archive built from the walked tower | 4-7 min + ~5 min archive |
| landing | every run, before moving `main` | tier 3; at a release step also the archive published, deployed and tested on the test host (charm `tests/http-checks`, `tests/unread-e2e`, `tests/browser-e2e`) | deployment ~15 min, tests ~6 min |

`pnpm check` runs svelte-check with `--fail-on-warnings`: syntax upstream
deprecates fails it on tower code too.  At upstream's Svelte 5.63 update
(step 504, `71195697c`) the tower followed upstream's own rewrite: `{@const
X = E}` becomes `{const X = $derived(E)}`, `class:name` directives become
the `class={[…, { name }]}` form, `use:action` becomes `{@attach action}`.
A conflict hunk whose upstream side is exactly that rewrite of its base
takes the commit's side with the same rewrite; commits carried from `main`
need the same migration of their new lines.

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
| 101-104 | `f0f121341` (sync stop/start) | `sable-core` `accounts::regression_tests`: two tests fail (idle sync service start, queued sync recovery) | `ed1a10d1d` (step 105); steps 102-104 walked without `cargo test` |
| 156-173 | `514fc5347` (taps on hidden call controls) | `tsc -p tests/tsconfig.browser.json`: TS2345 in `CallView.browser.test.ts`; vitest `call-fullscreen.browser.test.ts` "both fullscreen controls resize native video" (the native video intercepts the click) | `ac0b625e0` (step 174, "fix failing browser tests"; the only commit of 161-176 touching `src/lib/features/call/`); steps 157-173 walked with both listed, tier 3 at 176 green and the entries removed |

| 185-240 | `4518bceea` (`required_state` when clearing rooms read elsewhere) | `sable-core` `notifications::tests::read_rooms_asks_only_for_the_rooms_still_shown` | `b1c1b9180` (step 241) |
| 220-223 | Renovate merges | `Cargo.toml` bumped without `Cargo.lock` | `2c13febd1` (step 224); walked without checks |
| 234-249 | `0f79353d1` (profile cache) | a removed module still imported by two upstream components | `e793ca797` (step 249); walked with the core part only |
| 346-376 | `1c8517305` | `ShareTargetSheet` vitest x2 | `147265a4d` (step 377) |
| 348-375 | | `SetupRail` stories x4 | about `70788e0b6` (step 376) |
| 364-485 | `bd303629f` (animated thumbnails) | `sdk_helpers_tests` two media thumbnail tests (a real cache defect) | `0bffa6ff6` (step 486) |
| 390-402 | | `TimelineItemMedia.browser.test.ts` TS2345 | `c530c6068` (step 403) |
| 391-473 | `30d4ac6d5` (no alerts for state events) | `sdk_notification_tests::a_knock_alerts_like_a_join` | `8df1711b2` (step 474) |
| 409-415 | `2d0543e3e` (partial counts) | `room-list.svelte.test.ts` x2 | `1d21e6474` (step 416) |
| 428-482 | `b52afec9f` (edited marker on captions) | `TimelineItemMedia`/`TimelineItemOverflow` browser tests TS2322 | `b85355c39` (step 483) |
| 449-482 | `c0fb45d76` (bottom bar during tab fades) | `MobileNavDrawer.browser.test.ts` TS2345 | `b85355c39` (step 483) |
| 521-523 | `a549016f5` (room badge in the find-or-join dialog) | `svelte-check --fail-on-warnings`: 4 warnings in `FindOrJoinDialog.svelte` | `d71f0aad1` (step 524) |
| 540-543 | `6edadfce1` (personas removed from reactions) | `sable-core` does not compile (`SendGestureParams` ends with a dangling attribute); the release `v26.12.4` (step 542) does not build | `1a92dd6dc` (step 544) |
| 513- | `9afee0e0a` (image descriptions, a "Describe" action) | `StagedMediaCrop.browser.test.ts` "keeps each action label on one line at phone width": "Describe" wraps | not healed at step 548 |

Flaky upstream test seen at step 515 (not listed):
`TimelineItem.browser.test.ts` "a forwarded gallery keeps its label above
the media on desktop" (its gallery image not shown in time; 1 failure in 6
runs of the tower part, 0 in 5 alone, load ~60 from other jobs).

Flaky upstream test seen at step 388 (not listed):
`AccountSettings.browser.test.ts` "the account page with a wide banner
fits a 412px screen at 100% zoom" (1 failure in 1 full run, 0 in 5 alone).

A type error accepted this way is matched by file and error code only: a
second error of the same code in the same file would pass unseen.

Flaky upstream test (not a self-break, never listed): `sable-core`
`notifications::tests::a_cold_push_decrypts_from_androids_persisted_store`
(once also `a_cold_push_from_an_ignored_sender_is_discarded`) fails at
random when the whole test binary runs: a request meant for the test's
mock server goes to a SOCKS proxy on `127.0.0.1:1080`, as if another
test's proxy setting leaked (not proven).  Measured 4 failures in 10 runs
at step 105 and 2 in 10 at `v26.12.3` on the tower, 1 in 6 on pure
upstream at `ed1a10d1d`, 0 in 10 alone.  Since 2026-12-11 the tower
carries "test(core): stop the cold push tests from failing at random under
cargo test" and the core tier runs `cargo nextest` (one process per test):
the walk reruns nothing, and a test that fails then passes is a new flake
to measure and report.

## Expected breaking points (survey 2026-12-09, steps 1-153; 154-160 read 2026-12-10; 161-176 read 2026-12-14)

49 of the 153 commits touch files the tower edits.  Known from an earlier
rebase of 24 tower commits onto upstream of 2026-12-06:

| Step | Commit | What | Tower hit |
|---|---|---|---|
| 5 | `6a4f2445f` | sort rooms from the collapsed sidebar menu; a sidebar test sizes a width of 50 px | walked: test width 3.125rem, folded into the rem commit |
| 6 | `a3e6863f9` | rooms sorted per space: the sort button gets `spaceId` (`protocol.rs`) | walked: auto-resolved |
| 7 | `57e93bff6` | sections collapsed across reloads: `toggleCategory` renamed `toggleSection` | walked clean |
| 68 | `a65a087ab` | collapsed space header: the menu label becomes `menuLabel` | walked: `menuLabel` put into the tower's header markup |
| 82 | `fe34616b5` | upstream creates `RoomHeader.browser.test.ts` (the tower creates it too) | walked: one file, both sets of tests |
| 89, 145 | release merges `v26.12.2`, `v26.12.3` | `settings-changes.json` entries move under the release | walked clean; the colour names setting went under `v26.12.2` and was regenerated back under `upcoming` at landing 001 |
| 19, 75, 78, 108, 118, 132, 133, 141 | | `protocol.rs` / `protocol.ts` additions | walked clean (no conflict) |
| 141 | `5d07dd459` | redacting a redaction: `reset_overlay` replaces `overlay.lock().reset` in `subscriptions.rs` | walked clean; the thread replies commit adapted at its carry (mechanical) |

Release tags in the range: `v26.12.2` (step 89), `v26.12.3` (step 145),
`v26.12.4` (step 542, does not compile: no recipe), `v26.12.5` (step 547).

## Landing

Landing moves `main` (the shared checkout, other sessions working in it:
carry their commits and uncommitted work as `landing.md` says, never
stash or reset) to the tower at the walked tip, at every run, without
asking (user decision 2026-12-14), once tier 3 passes there.  What
`main` gained since the previous landing is carried first: new commits
cherry-picked, a tower commit tidied on `main` replaced by its new
version (fixup with the interdiff, then autosquash).  Asked with the
question tool, each separately, with the facts needed:

1. (none: the landing itself is no longer asked);
2. at a release step, committing the charm recipe `upgrade/build/<version>/` (patches,
   `Dockerfile` pins, `release`) in 0k-charms;
3. deploying the production host (pushing the charm repository, pulling
   it there, `compose up`: the pull brings every charm commit made since,
   so list them and say which services of that host they touch; the
   release's Content-Security-Policy is written and the web server
   reloaded by the deployment itself since 2026-12-09);
4. the Android release;
5. pushing to GitHub: `main` with `--force-with-lease`, plus the landing
   and backup tags so that every previous version stays reachable.  These
   tags are public: a landing tag's message holds no host, path or cost
   (the cost blocks go to the sync state directory).

The charm recipe of a release is made from the tower on that tag:
`git format-patch v<version>..<tip>` without the `docs(sync)` commits,
next to the charm's newest `Dockerfile` with the pins of the tag and
`SABLE_SOURCE_COMMIT` set to the tag's commit: the recipe fetches that
commit from our GitHub copy (`SABLE_SOURCE_REPO`), so `main` must be
pushed there before the charm builds it.  Since `v26.12.4` the build also
clones a git dependency from codeberg.org (`audiofox`, for
`sable-loopback`): codeberg down means no archive.  Before
committing it, the charm's `tests/run-local` (upgrade from the previous
recipe).  After the landing the main checkout is refreshed without a Rust
build: `pnpm install --frozen-lockfile --ignore-scripts` with the pinned
node and pnpm, the WebAssembly bindings copied from the sync worktree,
then `pnpm check`.

Done WITHOUT asking: walking, checks, tier 3, landing `main`, building
the patched web archive, publishing it to the downloads directory,
deploying and testing it on the test host (the operator's compose rules
apply to every compose command).

Android update check (decision 2026-12-09): the app will read GitHub's
latest release (`api.github.com/repos/0k/sable/releases/latest`,
`tag_name`) instead of `latest.json`, a change made on `main` by other
work, never in the sync worktree.  Before the first Android release after
it: check it is on `main`, announce that release one last time in
`latest.json` on branch `update-manifest` (phones on `0k.6` read it), then
propose deleting that branch.  The release `v26.12.3-0k.7` (2026-12-14)
was made without that change (user decision): it is still to do, and
`latest.json` on `update-manifest` announces `0k.7`.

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
- 2026-12-09 steps 90-145 (to `v26.12.3`): no tower stop; upstream
  self-break 101-104 (`sable-core` account tests); the flaky cold-push
  test seen at 105 and 106.  Tier 3 at 145: full vitest 9308 passed.
- 2026-12-10 landing land/sable/001 at step 145 (`v26.12.3`): two commits
  made on `main` meanwhile carried (one mechanical conflict in
  `subscriptions.rs`, `protocol.ts` regenerated), `settings-changes.json`
  regenerated into the colour names commit.  Full vitest 9319 passed; web
  archive of 29 patches deployed on the test host, then, on the user's
  decision, in production; `main` and the landing tags pushed to GitHub.
  No Android release (waiting for the update-check change).
- 2026-12-10 steps 146-160 (upstream's tip, no release yet): no tower
  stop; upstream self-break from 156 (call controls: one type error, one
  browser test), not healed at 160.  Tier 3 at 160: full vitest 9320
  passed, 1 failed (that self-break).
- 2026-12-14 steps 161-176 (upstream's tip, no release yet; nine of the
  16 touch files the tower edits: `en.json`, `protocol.ts`, timeline
  message and notice, `RoomNavHeader.svelte`, a sidebar test): no tower
  stop.  The self-break of 156 healed at 174 (`ac0b625e0`).  Tier 3 at
  176: full vitest 9320 passed, none failed.
- 2026-12-14 the user decides that every run lands.  Landing 002 at step
  176, between releases: the colour names commit as tidied on `main` and
  the 14 commits made on `main` carried (one stop, the nextest card's tier
  row next to rows the sync had changed).
- 2026-12-21/22 steps 177-450 (no release tag): upstream moved thread
  discovery, the profile cache, the member, pinned and rules views into
  the core, updated oxfmt and the type generator, and made every RPC
  result field required; semantic stops decided by the user at steps 230,
  255, 302-304, 398, 409 (above).  Tier 3 at 348, 388 and 398 (full vitest
  9942 passed).
- 2026-12-22/23 steps 451-510 (no release tag): the Svelte 5.63 rewrite
  (step 504: six stops resolved by the rewrite rule, the tower's own
  deprecated syntax migrated); upstream's partial-count plus removed (495);
  every self-break listed since step 364 healed.  Landing 003 at step 510:
  30 commits of `main` carried, stops at the space home (user decision),
  a Svelte rewrite of carried lines, the shrunk sync-gaps commit; tier 3:
  full vitest 10313 passed, `sable-core` green.
- 2026-12-28 steps 511-548 (releases `v26.12.4`, `v26.12.5`): image
  descriptions, accessibility fixes, upstream's clean-up of dead code and
  of repeated core helpers; stops resolved without a user decision at
  511, 512, 522-523 (README), 533, 538, 545 (above), an upstream flake at
  515; self-breaks at 521 and 540 healed, one at 513 not; the `v26.12.4`
  merge regenerated into each settings commit.  Landing 004 at step 548:
  tier 3 `sable-core` 2148 passed, typecheck clean, full vitest 10245
  passed, 1 failed (the self-break of step 513).
