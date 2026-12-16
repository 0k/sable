---
default: feature
---

A deployment can file parts of custom settings panels as advanced or hidden, with `parts` in the `settingsLevels` of `config.json`: the pronouns, the timezone, the biography, the banner buttons and "Other profile fields" of the profile editor, and the pronouns asked for by the account setup, the profile of a space, the look in a room or a space and the per-message profiles. A field left out keeps its value. A part the deployment does not name shows with what holds it, so without `parts` nothing changes.
