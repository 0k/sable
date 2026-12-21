# <img src="src/lib/assets/res/svg/logo.svg" alt="Sable" width="32" height="32"> Sable 0k

A fork of [Sable](https://git.sable.moe/SableClient/sable-next), the Matrix
client, for the people of the [0k.io](https://0k.io) Matrix server: Sable with
our own changes on top, moved onto Sable's latest code every week.

It is not endorsed by Sable's maintainers: please report problems
[here](https://github.com/0k/sable/issues), not to them.

## Install

- **Web**: [sable.0k.io](https://sable.0k.io).
- **Android** and **Linux**: from the
  [latest release](https://github.com/0k/sable/releases/latest), one APK per
  type of device, or an AppImage or a deb for 64-bit PCs. They install as
  **Sable 0k**, next to Sable, keep their data apart from it, and tell you
  when a new version is out.

## What differs from Sable

- **Bridged chats** (WhatsApp, Signal, Telegram through mautrix bridges): the
  room menus offer *Leave group on WhatsApp*, *Delete chat on WhatsApp…*,
  *Block on WhatsApp…* and *Hide until next message*, saying what really
  happens on the other network.
- **Fewer settings**: the settings people of 0k.io rarely need move behind an
  *Advanced settings* switch, and a few defaults are chosen for them.
- **Unread at a glance**: names of read rooms are dimmed, and replies in
  threads count as unread messages of their room.
- **Rooms that share a name** show the name of their space after theirs in
  lists.
- **Sign-in**: every sign-in method of the server is shown at once, password
  first.
- **Denser, calmer interface**: lower rows and headers, a narrower navigation
  rail, member lists folding like room lists, bold sender names, grey inline
  code, faded list and conversation edges.
- **No report goes to Sable's maintainers**: no crash reporting is built in,
  and *Get support* and *Report a problem* open our own room, `#sable:0k.io`.
  *View source* opens this repository, and *Vote on features* and *Donate*,
  which concern Sable, are gone.
- **Set up for 0k.io**: it offers `0k.io` as account provider (any other
  Matrix server still works).

## Versions and source

- Releases are tagged `v<Sable release>-0k.<N>`, for example `v26.12.3-0k.7`.
- `main` holds our commits on top of Sable's `main`. It is rewritten each time
  it moves onto newer Sable code; its earlier states stay under the
  `land/sable/*` tags.
- How the apps are built: [`packaging/0k/README.md`](packaging/0k/README.md).
- Development setup, as for Sable: the
  [Getting Started with Development](https://git.sable.moe/SableClient/sable-next#getting-started-with-development)
  section of Sable's README.

## License

AGPL-3.0-or-later, like Sable, with its additional permission for App Store
executables under MPL 2.0 (see [`LICENSE`](LICENSE)). The Sable name and logo
are covered by [`TRADEMARKS.md`](TRADEMARKS.md).
