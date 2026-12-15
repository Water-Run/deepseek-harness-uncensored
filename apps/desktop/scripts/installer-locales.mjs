/** Per-language JSON resources shared by NSIS packaging, native UI tests and the i18n check. */
import { readFileSync, readdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const defaultDirectory = fileURLToPath(new URL('../installer/locales/', import.meta.url))

/**
 * Read and validate installer translations before generating compiler input.
 * @param {string} directory - Directory containing one JSON file per installer language.
 * @returns {{id: string, nsisLanguage: string, strings: Record<string, string>, uninstaller: Record<string, string>}[]} Complete language resources.
 */
export function readInstallerLocales(directory = defaultDirectory) {
  const locales = readdirSync(directory).filter(name => name.endsWith('.json')).sort((a, b) =>
    a === 'en_US.json' ? -1 : b === 'en_US.json' ? 1 : a.localeCompare(b)).map(name => {
    if (!/^[a-z]{2}_[A-Z]{2}\.json$/u.test(name)) throw new Error(`${name}: invalid installer language filename`)
    /** @type {unknown} */
    const resource = JSON.parse(readFileSync(`${directory}/${name}`, 'utf8'))
    if (typeof resource !== 'object' || resource === null || !('nsisLanguage' in resource)
      || typeof resource.nsisLanguage !== 'string' || !/^[A-Z]+$/u.test(resource.nsisLanguage)) {
      throw new Error(`${name}: invalid NSIS language identifier`)
    }
    /** @param {unknown} value - Parsed JSON dictionary. @returns {Record<string, string>} Nonempty text values. */
    const dictionary = (value) => {
      if (typeof value !== 'object' || value === null || Array.isArray(value)) throw new Error(`${name}: expected text dictionary`)
      /** @type {Record<string, string>} */
      const result = {}
      for (const [key, text] of Object.entries(value)) {
        if (typeof text !== 'string' || text.trim() === '') throw new Error(`${name}: ${key} must be nonempty text`)
        if (/[\u200b\ufeff]/u.test(text)) throw new Error(`${name}: ${key} contains an invisible locale character`)
        result[key] = text
      }
      return result
    }
    const strings = dictionary('strings' in resource ? resource.strings : undefined)
    if (Object.keys(strings).some(key => !/^INSTALLER_[A-Z_]+$/u.test(key))) throw new Error(`${name}: invalid installer string key`)
    return { id: name.slice(0, -5), nsisLanguage: resource.nsisLanguage, strings,
      uninstaller: dictionary('uninstaller' in resource ? resource.uninstaller : undefined) }
  })
  for (const id of ['en_US', 'zh_CN']) {
    if (!locales.some(locale => locale.id === id)) throw new Error(`installer locales: missing ${id}.json`)
  }
  const english = locales.find(locale => locale.id === 'en_US')
  if (!english || Object.keys(english.strings).length === 0) throw new Error('installer locales: missing English strings')
  if (Object.keys(english.uninstaller).sort().join(',') !== 'cancel,close,confirmBody,confirmPrimary,confirmTitle,edition,finishBody,finishTitle,product,progressStatus,progressTitle,versionLabel') throw new Error('installer locales: expected the uninstaller page text')
  const languages = new Set()
  for (const locale of locales) {
    if (languages.has(locale.nsisLanguage)) throw new Error(`${locale.id}: duplicate NSIS language ${locale.nsisLanguage}`)
    languages.add(locale.nsisLanguage)
    for (const field of ['strings', 'uninstaller']) {
      const expected = english[field]
      const actual = locale[field]
      if (Object.keys(expected).sort().join(',') !== Object.keys(actual).sort().join(',')) throw new Error(`${locale.id}: ${field} keys differ from English`)
      for (const [key, text] of Object.entries(expected)) {
        const placeholders = (/** @type {string} */ value) => (value.match(/\{productName\}|%.?|(?<![A-Za-z0-9/])\/[A-Z][A-Z_]*(?:=[\w-]+)?/gu) ?? []).join(',')
        if (placeholders(text) !== placeholders(actual[key])) throw new Error(`${locale.id}: ${key} changes format placeholders or commands`)
      }
    }
  }
  return locales.filter(locale => locale.id === 'en_US' || locale.id === 'zh_CN')
}

/**
 * Generate guarded NSIS LangString declarations from validated JSON resources.
 * @param {ReturnType<typeof readInstallerLocales>} locales - Resources for all languages or one isolated native-test build.
 * @returns {string} UTF-8 NSIS source; only {productName} expands to the build-owned PRODUCT_NAME macro.
 */
/**
 * List every language string of one resource, naming the uninstaller keys the way NSIS declares them.
 * @param {{strings: Record<string, string>, uninstaller: Record<string, string>}} locale - One language resource.
 * @returns {[string, string][]} Language string names paired with their text.
 */
function installerEntries(locale) {
  const uninstaller = Object.entries(locale.uninstaller).map(([key, text]) =>
    [`UNINSTALLER_${key.replace(/([a-z0-9])([A-Z])/gu, '$1_$2').toUpperCase()}`, text])
  return [...Object.entries(locale.strings), ...uninstaller]
}

export function renderInstallerStrings(locales) {
  const escape = (/** @type {string} */ text) => text.replace(/\$|"|\r|\n/gu, character => ({ '$': '$$', '"': '$\\"', '\r': '$\\r', '\n': '$\\n' })[character])
  const product = JSON.parse(readFileSync(new URL('../../../product.json', import.meta.url), 'utf8'))
  const components = [product.upstreamVersion, product.purge.version]
  if (!components.every(version => typeof version === 'string' && /^[0-9][a-zA-Z0-9.-]*$/u.test(version))) {
    throw new Error('installer locales: invalid component version')
  }
  const header = '!define DSHU_KERNEL "' + product.upstreamVersion + '"\n!define DSHU_PURGE "' + product.purge.version + '"\n'
  // The UI language can change between setup and removal.
  const uninstallLinks = locales.map(locale => {
    const label = locale.uninstaller.confirmPrimary
    if (!label || /[\\/<>:"|?*]/u.test(label)) throw new Error('Invalid uninstaller shortcut label')
    return '  Delete "$SMPROGRAMS\\${MENU_FILENAME}\\' + escape(label) + ' ${PRODUCT_NAME}.lnk"'
  })
  const cleanup = ['!macro RemoveUninstallLinks', ...uninstallLinks, '!macroend', ''].join('\n')
  return header + cleanup + locales.map(locale =>
    `!ifdef LANG_${locale.nsisLanguage}\n` + installerEntries(locale).map(([key, text]) =>
      `LangString ${key} \${LANG_${locale.nsisLanguage}} "${escape(text).replaceAll('{productName}', '${PRODUCT_NAME}')}"\n`).join('') + '!endif\n').join('')
}

if (import.meta.main) {
  const locales = readInstallerLocales()
  console.log(`verify-installer-locales: ${locales.length} languages have matching keys and format placeholders.`)
}
