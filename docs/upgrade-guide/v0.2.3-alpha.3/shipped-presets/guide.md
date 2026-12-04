---
kind: upgrade-guide
description: "The DSHU Web and Desktop profiles offer four execution presets for new Sessions."
---

# Execution presets in the DSHU distribution

English | [中文](guide.zh.md)

## Change

The Web and Desktop profiles offer Default, Security, Reverse engineering and Writing for new Sessions, in that order. PTC and Minimal stay registered but hidden, so a historical Session that uses either one still starts and the selector never offers them to a new Session. Saved Sessions retain their preset IDs, and starting an Agent requires its preset to be available.

Security and Reverse engineering now mount the tools they own. Security adds its engagement playbooks; Reverse engineering adds the `rea_tools` discovery consumer, which starts the bundled REA engine on demand and enables the exact analysis tools the conversation asks for. The engine runs as an external Node process outside ASAR.

## Migration

Desktop packaging carries `rea-agents` in the runtime closure and unpacks it beside the assembled application.

1. New Sessions start in Default. Check the mode selector before sending the first message; the Session keeps its mode afterwards.
2. Selecting Security for the first time in a Host launch returns `security-entry/required` until that launch records the acknowledgement. Confirm the entry notice once per launch; the acknowledgment is not stored across restarts.
3. Reverse engineering requires full access for the conversation, and REA must be enabled under Settings → Modes → Reverse engineering. Without either, `rea_tools` reports the reason instead of starting a process.
4. Existing Session logs, case ledgers and workspace materials keep working. A Session whose preset ID is PTC or Minimal still opens.
