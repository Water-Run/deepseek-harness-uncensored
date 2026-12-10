---
kind: upgrade-guide
description: "Custom Seep asset directories must contain regular articles and ordinary directories."
---

# Use ordinary directories for Seep reference text

English | [中文](guide.zh.md)

## Change

The Seep index previously followed linked Markdown files and linked corpus roots. Indexing now stops on a symbolic link or Windows junction at `assetRoot`, at a corpus root, or inside a corpus directory. This affects installations with a custom asset tree.

## Migration

1. Set `assetRoot` to the absolute path of an ordinary directory containing `kb`, `softseep`, and `exe-reverse`.
2. Place a regular copy of each intended reference inside the corresponding directory. Reload the plugin and search for a known article title to confirm that the index opens.
