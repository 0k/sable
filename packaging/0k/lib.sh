# shellcheck shell=bash
## Steps shared by the builds of Sable 0k.  Sourced by build-android and
## build-linux, from the source root.

## No build of Sable 0k reports to Sable's Sentry, nor uploads to it.
unset VITE_SENTRY_DSN SENTRY_AUTH_TOKEN

## build_web VERSION: builds the web assets of Sable 0k into dist/, then lays
## the settings policy every build of this branch carries, and the values of
## Sable 0k (packaging/0k/config.json), over dist/config.json.
build_web() {
    local version="$1" here
    here=$(dirname "${BASH_SOURCE[0]}")
    export VITE_APP_VERSION="$version" SABLE_BUILD_FLAVOR=stable SABLE_FOSS=1
    node scripts/build/build-wasm.mjs --release
    node_modules/.bin/vite build
    node "$here/apply-settings-policy.mjs" dist/config.json "$here/config.json"
}

## write_checksums VERSION OUTDIR: SHA256SUMS of every file of the release
## in OUTDIR, the APKs and the Linux app alike.
write_checksums() {
    local version="$1" out="$2"
    (cd "$out" && sha256sum sable-0k-"$version"-* > SHA256SUMS)
}
