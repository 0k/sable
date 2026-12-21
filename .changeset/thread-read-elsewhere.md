---
default: patch
---

A thread read on another device no longer keeps unread replies here. When Sable held replies of the thread but not the one it was read to, it counted every reply it held, and opening the thread did not clear them. With "Count the mentions missed while away" on, Sable now asks the homeserver for the replies of such a thread, back to the one read, and counts the replies sent after it only.
