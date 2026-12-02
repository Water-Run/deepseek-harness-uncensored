---
kind: upgrade-guide
description: "How session deletion handles a requested conversation or catalogued child omitted from the listings."
---

# Verify the owner of an unlisted conversation before deleting it

English | [中文](guide.zh.md)

## Change

`session/delete` checks storage by ID when the listings omit the requested conversation or a catalogued child. A header read failure stops the operation. A stored child must belong to the expected parent. If preparation fails before storage removal, a retry determines the family again.

## Migration

1. When deletion reports that it could not verify ownership, preserve the log. Check that the Host can read the file and that the reader supports its format before retrying.
2. Check the conversation and its parent in a reader that supports the stored format. Request deletion from the owning conversation for a delegated child. Select an independent fork separately if you intend to delete it too.
