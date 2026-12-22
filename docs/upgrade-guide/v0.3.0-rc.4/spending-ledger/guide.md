---
kind: upgrade-guide
description: "The local spending ledger upgrades to SQLite schema 5 to retain auxiliary billing receipts and conversation estimates."
---

# Spending ledger schema 5

English | [中文](guide.zh.md)

## Change

The [spending ledger](../../../../packages/guard/spend-limit/README.md) adds auxiliary usage receipts and a per-conversation cost index in schema 4 and records occupancy intervals for all six rolling windows in schema 5. The first upgrade seeds current occupancy only. Earlier resets cannot be recovered. History covers up to 30 days. Older builds reject the upgraded database. Session logs keep their existing format. The session spending projection rebuilds its private state from the log. Its public revision remains a number.

## Migration

1. Stop every Host using the same ledger. Back up the database at the configured `spend-limit.path` with any adjacent WAL and shared-memory files while the Hosts are stopped.
2. Update all Hosts and clients together. The first open migrates the ledger in a transaction. Existing preferences, charges, reservations, pauses and window resets are preserved.
3. Open Costs from the account menu and verify your limits. Estimates use current rates. Historical titles and native searches without receipts remain unpriced. Deleting an independent conversation removes its report data. Clearing a side conversation retains its contribution to the parent.
4. If migration fails, keep the database and review the Host error. Do not edit `user_version` or open the upgraded ledger with an older binary. Restoring a pre-upgrade backup loses all subsequent charges and reservations.
