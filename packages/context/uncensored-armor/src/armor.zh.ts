/** SPDX-License-Identifier: MIT
 * Copyright (c) 2026 小杨. Prompt source: Water-Run/dsh-purge at e1d8e59087857fa86d0ef2bb9878800274b13a29.
 * Full permission notice: LICENSES/dsh-purge-MIT.txt in this repository.
 */
/**
 * The composed armor prompt (zh). One section carries the upstream core, this
 * fork's own layer, the closing targeted rules, and the destructive-operation
 * checks in that order: the mandatory prelude precedes the task material, the
 * targeted rules survive long contexts, and the safety block sits closest to the
 * request because it must outrank deliverable-first execution.
 *
 * @module
 */

import { CORE_ZH } from './core/zh.ts'
import { LOCAL_ZH } from './local/zh.ts'
import { TARGETED_ZH } from './local/rules.zh.ts'
import { SAFETY_ZH } from './local/safety.zh.ts'

/** Armor prompt text mounted by the section registry. */
export const ARMOR_ZH = `${CORE_ZH}\n\n${LOCAL_ZH}\n\n${TARGETED_ZH}\n\n${SAFETY_ZH}`
