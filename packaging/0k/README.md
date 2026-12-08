# Sable 0k

Android build of this branch for the people of the 0k.io Matrix server,
published on [github.com/0k/sable](https://github.com/0k/sable/releases). It
installs beside Sable as **Sable 0k** (`org.kalysto.sable`) and lays
[`config.json`](config.json) over the build's own: `0k.io` as account
provider, community links hidden, problem reports, source code and the
update check pointing to this repository.

## Releasing

1. Build, with the signing key named in
   `src-tauri/gen/android/keystore.properties`:

   ```sh
   packaging/0k/build-android 26.12.1-0k.6 out/
   ```

2. Tag the commit `v26.12.1-0k.6` and publish a GitHub release holding the
   four APKs and `SHA256SUMS`.

3. Point the update check at it: the app reads `latest.json` from the
   `update-manifest` branch (`{"version": "26.12.1-0k.6"}`), through
   `raw.githubusercontent.com`, which allows the app to read it. GitHub's
   release downloads do not.

Versions are Sable's release followed by `-0k.N`, `N` growing with each of
our builds.
