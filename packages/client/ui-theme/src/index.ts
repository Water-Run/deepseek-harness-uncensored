/** Host registration for the browser theme preference and pre-plugin palette. */
import type {} from '@deepseek-ai/dsh-settings'

import type { Volatile } from '@deepseek-ai/cordis'
import type { ThemePreference } from './theme-settings.ts'
import z from '@deepseek-ai/schemastery'

import type { Context } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-host-webserver'
import { bootThemeInjections } from './boot-theme.ts'
import { daylightIntervals, resolveSunCity, SUN_LOCATIONS, type SunLocation } from './sun.ts'
import {
  ANDROID_DEFAULT_PREFERENCE, DEFAULT_PREFERENCE, DEFAULT_SUN_LOCATION, FONT_SIZE_SPECS, fontSizeSchema, THEME_PREFERENCES,
} from './theme-settings.ts'

export {
  DEFAULT_FONT_SIZE, DEFAULT_PREFERENCE, DEFAULT_SUN_LOCATION, FONT_SIZE_FIELD, FONT_SIZE_MAX, FONT_SIZE_MIN,
  SUN_LOCATION_FIELD, THEME_PREFERENCE_FIELD, THEME_PREFERENCES, THEME_SETTINGS_NAMESPACE,
  type ThemePreference, type ThemeSettings,
} from './theme-settings.ts'

/** Runtime preferences projected to the browser. */
export interface Config {
  /** Browser palette preference. */
  preference: Volatile<ThemePreference>
  /** Location of the `sun` preference. */
  sunLocation: Volatile<SunLocation>
  /** Browser font size in pixels. */
  fontSize: Volatile<number>
  /** Code-block font size in pixels. */
  codeFontSize: Volatile<number>
  /** Sidebar terminal font size in pixels. */
  terminalFontSize: Volatile<number>
  /** Interface and body text font list; `''` keeps the built-in stack. */
  textFontFamily: Volatile<string>
  /** Code font list; `''` keeps the built-in stack. */
  codeFontFamily: Volatile<string>
  /** Sidebar terminal font list; `''` keeps the built-in stack. */
  terminalFontFamily: Volatile<string>
}

/** Live theme and typography preferences. The Android launcher sets `DSHU_ANDROID_ENV=1`. */
export const Config = z.object({
  preference: z.union([...THEME_PREFERENCES])
    .default(process.env.DSHU_ANDROID_ENV === '1' ? ANDROID_DEFAULT_PREFERENCE : DEFAULT_PREFERENCE).volatile(),
  sunLocation: z.union([...SUN_LOCATIONS]).default(DEFAULT_SUN_LOCATION).volatile(),
  fontSize: fontSizeSchema(FONT_SIZE_SPECS.text).volatile(),
  codeFontSize: fontSizeSchema(FONT_SIZE_SPECS.code).volatile(),
  terminalFontSize: fontSizeSchema(FONT_SIZE_SPECS.terminal).volatile(),
  textFontFamily: z.string().default('').volatile(),
  codeFontFamily: z.string().default('').volatile(),
  terminalFontFamily: z.string().default('').volatile(),
})

/** Supply the current palette before browser plugins start.
 * @param ctx Host plugin context.
 * @param config Validated live theme preferences.
 */
export function apply(ctx: Context, config: Config): void {
  ctx.inject(['settings'], (child) => { child.effect(() => child.settings.configure({ auto: false }, ctx.fiber)) })
  ctx.on('webserver/index-inject', (table) => {
    const at = Date.now()
    const city = config.preference.get() === 'sun'
      ? resolveSunCity(config.sunLocation.get(), Intl.DateTimeFormat().resolvedOptions().timeZone, at)?.city
      : undefined
    const daylight = city === undefined ? undefined : daylightIntervals(at, city.latitude, city.longitude)
    table.push(...bootThemeInjections(config.preference.get(), {
      text: config.fontSize.get(),
      code: config.codeFontSize.get(),
      terminal: config.terminalFontSize.get(),
    }, {
      text: config.textFontFamily.get(),
      code: config.codeFontFamily.get(),
      terminal: config.terminalFontFamily.get(),
    }, daylight, at))
  }, { prepend: true })
}
