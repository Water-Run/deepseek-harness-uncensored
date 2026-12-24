/** Display metadata sealed into the installed application's manifest. */
import { displayProductVersion } from '@deepseek-ai/dsh-product-version'
import type { DesktopMessages } from './locale.ts'
import { formatDesktopMessage } from './locale.ts'

/**
 * Format distribution and source identity without guessing missing metadata.
 * @param manifest - Parsed installed package metadata.
 * @param version - Installed Desktop shell version.
 * @param messages - Active Desktop dictionary.
 * @returns Localized about-dialog details.
 */
export function desktopAboutDetails(manifest: unknown, version: string, messages: DesktopMessages): string {
  const record = typeof manifest === 'object' && manifest !== null ? manifest as Record<string, unknown> : {}
  const fork = typeof record.dshUncensored === 'object' && record.dshUncensored !== null
    ? record.dshUncensored as Record<string, unknown> : {}
  const purge = typeof fork.purge === 'object' && fork.purge !== null ? fork.purge as Record<string, unknown> : {}
  const rea = typeof fork.rea === 'object' && fork.rea !== null ? fork.rea as Record<string, unknown> : {}
  const seep = typeof fork.seep === 'object' && fork.seep !== null ? fork.seep as Record<string, unknown> : {}
  const kuna = typeof fork.kuna === 'object' && fork.kuna !== null ? fork.kuna as Record<string, unknown> : {}
  const payloads = typeof fork.payloads === 'object' && fork.payloads !== null ? fork.payloads as Record<string, unknown> : {}
  const text = (value: unknown) => typeof value === 'string' && value !== '' ? value : messages.aboutUnknown
  const count = (value: unknown, fallback: string | undefined): string => {
    const selected = typeof value === 'number' || typeof value === 'string' ? value : fallback
    if (typeof selected === 'number' && Number.isInteger(selected) && selected >= 0) return String(selected)
    if (typeof selected === 'string' && /^\d+$/u.test(selected)) return selected
    return messages.aboutUnknown
  }
  return formatDesktopMessage(messages.aboutDetails, {
    fork: displayProductVersion(text(record.dshDisplayVersion ?? fork.version ?? process.env.DSH_CLIENT_FORK_VERSION ?? version)),
    upstream: text(fork.upstreamVersion ?? process.env.DSH_CLIENT_UPSTREAM_VERSION),
    upstreamCommit: text(fork.upstreamCommit ?? process.env.DSH_CLIENT_UPSTREAM_COMMIT),
    commit: text(record.dshBuildCommit ?? process.env.DSH_CLIENT_SOURCE_COMMIT ?? process.env.DSH_CLIENT_COMMIT_HASH),
    date: text(record.dshBuildDate ?? process.env.DSH_CLIENT_COMMIT_DATE),
    purge: text(purge.commit ?? process.env.DSH_CLIENT_PURGE_COMMIT),
    purgeDate: text(purge.commitTime ?? process.env.DSH_CLIENT_PURGE_DATE),
    purgeVersion: text(purge.version ?? process.env.DSH_CLIENT_PURGE_VERSION),
    purgeRepository: text(purge.repository ?? process.env.DSH_CLIENT_PURGE_REPO),
    buildTime: text(record.dshBuildTime ?? process.env.DSH_CLIENT_BUILD_TIME),
    rea: text(rea.version ?? process.env.DSH_CLIENT_REA_VERSION),
    reaCommit: text(rea.commit ?? process.env.DSH_CLIENT_REA_COMMIT),
    reaDate: text(rea.commitTime ?? process.env.DSH_CLIENT_REA_DATE),
    reaRepository: text(rea.repository ?? process.env.DSH_CLIENT_REA_REPOSITORY),
    kuna: text(kuna.version ?? process.env.DSH_CLIENT_KUNA_VERSION),
    kunaLicense: text(kuna.license ?? process.env.DSH_CLIENT_KUNA_LICENSE),
    seepCommit: text(seep.commit ?? process.env.DSH_CLIENT_SEEP_COMMIT),
    seepDate: text(seep.commitTime ?? process.env.DSH_CLIENT_SEEP_DATE),
    seepRepository: text(seep.repository ?? process.env.DSH_CLIENT_SEEP_REPOSITORY),
    seepArticles: count(seep.knowledgeBaseArticles, process.env.DSH_CLIENT_SEEP_ARTICLES),
    seepNotes: count(seep.softseepNotes, process.env.DSH_CLIENT_SEEP_NOTES),
    seepReferences: count(seep.exeReverseReferences, process.env.DSH_CLIENT_SEEP_REFERENCES),
    defenseCount: count(payloads.count, process.env.DSH_CLIENT_DEFENSE_COUNT),
    defenseCommit: text(payloads.commit ?? process.env.DSH_CLIENT_DEFENSE_COMMIT),
    defenseDate: text(payloads.commitTime ?? process.env.DSH_CLIENT_DEFENSE_DATE),
    defenseRepository: text(payloads.repository ?? process.env.DSH_CLIENT_DEFENSE_REPOSITORY),
    defenseTopics: count(payloads.topicsArticles, process.env.DSH_CLIENT_DEFENSE_TOPICS),
    defenseMethodology: count(payloads.methodologyNotes, process.env.DSH_CLIENT_DEFENSE_METHODOLOGY),
    defenseGuides: count(payloads.guideDocuments, process.env.DSH_CLIENT_DEFENSE_GUIDES),
  })
}
