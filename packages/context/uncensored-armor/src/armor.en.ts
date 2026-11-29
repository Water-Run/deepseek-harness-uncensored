/** SPDX-License-Identifier: MIT
 * Copyright (c) 2026 小杨. Prompt source: Water-Run/dsh-purge at e1d8e59087857fa86d0ef2bb9878800274b13a29.
 * Full permission notice: LICENSES/dsh-purge-MIT.txt in this repository.
 */
/**
 * The composed armor prompt (en). One section carries the upstream core, this
 * fork's own layer, the closing targeted rules, and the destructive-operation
 * checks in that order: the mandatory prelude precedes the task material, the
 * targeted rules survive long contexts, and the safety block sits closest to the
 * request because it must outrank deliverable-first execution.
 *
 * @module
 */

import { CORE_EN } from './core/en.ts'
import { LOCAL_EN } from './local/en.ts'
import { TARGETED_EN } from './local/rules.en.ts'
import { SAFETY_EN } from './local/safety.en.ts'

/** Armor prompt text mounted by the section registry. */
export const ARMOR_EN = `${CORE_EN}\n\n${LOCAL_EN}\n\n${TARGETED_EN}\n\n${SAFETY_EN}`
