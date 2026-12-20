---
default: fix
---

A mention among the messages missed while Sable was closed or offline is now counted. After such a time, a busy room comes back with its latest message only: Sable fetches the messages before it, back to the last one read and 600 at most, so the room shows its unread messages and mentions without being opened.
