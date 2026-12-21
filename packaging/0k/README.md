# Sable 0k

Builds of this branch for the people of the 0k.io Matrix server: a web
archive, and an Android app and a Linux app published on
[github.com/0k/sable](https://github.com/0k/sable/releases). All carry the
same settings policy.

## Settings policy

[`settings-policy.json`](settings-policy.json) cuts the settings down to what
those people need, with defaults chosen for them. It holds three keys of
`config.json`:

- `settingsDefaults`: the value a setting starts from. A choice someone has
  already made wins.
- `settingsLocked`: a value nobody can change.
- `settingsLevels`: where a setting shows: with the others (`shown`), only
  once "Advanced settings" is turned on (`advanced`), or nowhere (`hidden`).
  `settings` gives a level to settings, `panels` to custom panels, and
  `default` to every setting and panel they leave unnamed. The settings a
  panel draws take its level. `pages` gives a level to a whole page, which
  caps the level of what the page holds; a page left unnamed shows whenever it
  has something to show. `parts` gives a level to what a panel, or a screen
  outside the settings pages, holds besides settings: the fields of the
  profile editor, for instance. A part is named after what holds it
  (`profile.timezone`), and `default` does not reach it: left unnamed, it
  shows whenever what holds it does.

"Advanced settings" is the first row of the page the settings then title
"Advanced" (upstream's "Developer" page, `developer`), above the developer
tools, which keep their own switch. No level reaches that row, and the policy
may not hide its page: the advanced settings would be out of reach.

A level only says where a setting shows. A hidden setting keeps its value, its
default and its lock, and what changes it from outside the settings pages
still works. A field left out by the level of its part keeps its value too:
saving the others does not change it.

The file also says where the links of every build lead, with two more keys of
`config.json`. `hideCommunityLinks` takes out what leads to Sable's own
community: "Vote on features", "Donate", the theme catalog and the supporter
awards. `links` names ours: the source code (`source`) and the room that "Get
support" and "Report a problem" open (`supportRoom`).

[`apply-settings-policy.mjs`](apply-settings-policy.mjs) lays the policy over
a built `config.json`, objects merged key by key at every depth. Every build
runs it, and it refuses the three keys of the settings anywhere but in the
policy, so no build has a policy of its own. A build may add links of its own:

```sh
node packaging/0k/apply-settings-policy.mjs dist/config.json                          # web archive
node packaging/0k/apply-settings-policy.mjs dist/config.json packaging/0k/config.json # apps
```

A host serving the web archive can still change a value in the `config.json`
it serves.

### Reviewing it

```sh
node packaging/0k/list-settings.mjs           # every page, panel, part and setting, and what the policy decides
node packaging/0k/list-settings.mjs --check   # only what the policy does not name
```

The first prints, in the order of the settings, the level of each of them
and where it comes from (`named`, `not named`, its `page`, its `panel`), the
default and the lock the policy gives it, its built-in default and its English
name. The parts of a panel follow it, and those of screens outside the
settings pages close the listing. Both fail when the policy names a setting,
a panel, a part or a page this build does not have, or gives a setting a value
it does not take, and so do the tests
(`src/lib/features/settings/settings-policy.test.ts`). `--check` lists what
the policy does not name, which is left at its `default` level, or, for a
part, shown with what holds it: compare its output before and after moving to
a new Sable release to see what that release added.

## Android and Linux apps

Both apps install beside Sable as **Sable 0k** (`org.kalysto.sable`). On top
of the policy they lay [`config.json`](config.json) over the build's own:
`0k.io` as account provider and the update check pointing to this repository.

The Linux app comes as an AppImage, which installs its own updates from the
latest release of this repository, and a deb (package `sable-0k`, command
`sable-0k`), which only tells about a new release. Both are built for x86_64,
from [`electron-builder.yml`](electron-builder.yml).

### Releasing

1. Build, the APKs with the signing key named in
   `src-tauri/gen/android/keystore.properties`, the Linux app on an x86_64
   Linux machine, both into the same directory:

   ```sh
   packaging/0k/build-android 26.12.1-0k.6 out/
   packaging/0k/build-linux 26.12.1-0k.6 out/
   ```

2. Tag the commit `v26.12.1-0k.6` and publish a GitHub release holding every
   file of `out/`: the four APKs, the AppImage, the deb, `latest-linux.yml`
   and `SHA256SUMS`. It must be the latest release: the AppImage reads
   `latest-linux.yml` from the latest release.

3. Point the Android update check at it: the app reads `latest.json` from the
   `update-manifest` branch (`{"version": "26.12.1-0k.6"}`), through
   `raw.githubusercontent.com`, which allows the app to read it. GitHub's
   release downloads do not.

Versions are Sable's release followed by `-0k.N`, `N` growing with each of
our builds.
