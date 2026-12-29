// Panel UI language: per-language tables in src/locales, en as reference and fallback.
// Pure (no host): the panel decides the code from the `language` setting or Orca's locale.
import de from '../locales/de'
import en from '../locales/en'
import es from '../locales/es'
import fr from '../locales/fr'
import ja from '../locales/ja'
import pt from '../locales/pt'
import zh from '../locales/zh'

export type Strings = typeof en
export type Lang = 'pt' | 'en' | 'es' | 'de' | 'fr' | 'zh' | 'ja'

export const TABLES: Record<Lang, Strings> = { pt, en, es, de, fr, zh, ja }
export const LANGS = Object.keys(TABLES) as Lang[]

/** BCP-47 tag each table is written in (for Intl). */
export const LOCALE_TAG: Record<Lang, string> = { pt: 'pt-BR', en: 'en', es: 'es', de: 'de', fr: 'fr', zh: 'zh-CN', ja: 'ja' }

/** Native names: the same in every UI language, so people find their own. */
export const LANG_NAMES: Record<Lang, string> = {
  pt: 'Português (Brasil)',
  en: 'English',
  es: 'Español',
  de: 'Deutsch',
  fr: 'Français',
  zh: '简体中文',
  ja: '日本語'
}

/** pt-BR, pt_PT, EN-gb, zh-TW... -> a supported code; anything else -> en. */
export function resolveLang(code: string | null | undefined): Lang {
  const primary = String(code ?? '').trim().toLowerCase().split(/[-_]/)[0]
  return (LANGS as string[]).includes(primary) ? (primary as Lang) : 'en'
}

/** The `language` setting wins unless it is "auto" (or empty/unknown); then Orca's locale. */
export function pickLang(setting: unknown, orcaLocale: string | null | undefined): Lang {
  if (typeof setting === 'string' && setting !== 'auto' && (LANGS as string[]).includes(setting)) return setting as Lang
  return resolveLang(orcaLocale)
}

export function fill(s: string, vars: Record<string, string | number> = {}): string {
  return s.replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? String(vars[k]) : m))
}

export type T = Strings & {
  lang: Lang
  fmt: (s: string, vars?: Record<string, string | number>) => string
  plural: (e: { one: string; other: string }, n: number) => string
  /** "2 min. ago" / "há 2 min." / "2分钟前" for an epoch-ms timestamp. */
  ago: (at: number, now?: number) => string
}

const cache = new Map<Lang, T>()

export function strings(lang: Lang): T {
  const hit = cache.get(lang)
  if (hit) return hit
  const tag = LOCALE_TAG[lang]
  const pr = new Intl.PluralRules(tag)
  const nf = new Intl.NumberFormat(tag)
  const rtf = new Intl.RelativeTimeFormat(tag, { numeric: 'auto', style: 'short' })
  const t: T = {
    ...en,
    ...TABLES[lang],
    lang,
    fmt: fill,
    plural: (e, n) => fill(e[pr.select(n) as 'one' | 'other'] ?? e.other, { n: nf.format(n) }),
    ago: (at, now = Date.now()) => relativeTime(rtf, at, now)
  }
  cache.set(lang, t)
  return t
}

const UNITS: [Intl.RelativeTimeFormatUnit, number][] = [
  ['year', 365 * 86400],
  ['month', 30 * 86400],
  ['week', 7 * 86400],
  ['day', 86400],
  ['hour', 3600],
  ['minute', 60]
]

export function relativeTime(rtf: Intl.RelativeTimeFormat, at: number, now: number): string {
  const diff = Math.round((at - now) / 1000)
  const abs = Math.abs(diff)
  for (const [unit, secs] of UNITS) if (abs >= secs) return rtf.format(Math.trunc(diff / secs), unit)
  return rtf.format(abs < 10 ? 0 : diff, 'second')
}
