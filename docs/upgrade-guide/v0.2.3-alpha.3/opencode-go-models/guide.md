---
kind: upgrade-guide
description: "The OpenCode Go preset offers the current Go chat catalog and discovers additional chat models from the provider."
---

# Refresh OpenCode Go chat models

English | [中文](guide.zh.md)

## Change

The OpenCode Go preset previously inherited pi-ai's bundled list. The default catalog now includes GLM-5.4, Kimi K3.1 Pro and Qwen4 Max. Fetching available models uses the public Go directory and filters for chat. Decision and embedding models require separate APIs. [OpenCode Go documentation](https://opencode.ai/docs/console/go/#models)

## Migration

1. After upgrading, open the OpenCode Go provider in model settings. A route using the default catalog picks up the new models automatically.
2. If the route has an explicit model list, fetch available models, select the desired entries and save. Check the chosen ID in the conversation model selector.
