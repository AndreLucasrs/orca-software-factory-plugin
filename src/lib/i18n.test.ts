// Tabelas de idioma do painel: mesmas chaves e mesmos {placeholders} que en, nada vazio.
import { assert, test } from 'orca/testing'
import { LANGS, pickLang, relativeTime, resolveLang, strings, TABLES } from './i18n'

function flat(obj: Record<string, unknown>, prefix = ''): Record<string, unknown> {
  const out: Record<string, unknown> = {}
  for (const [k, v] of Object.entries(obj)) {
    if (v && typeof v === 'object') Object.assign(out, flat(v as Record<string, unknown>, `${prefix}${k}.`))
    else out[`${prefix}${k}`] = v
  }
  return out
}
const placeholders = (s: unknown) => [...String(s).matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort()

test('os sete idiomas existem', () => {
  assert.deepEqual([...LANGS].sort(), ['de', 'en', 'es', 'fr', 'ja', 'pt', 'zh'])
})

test('cada idioma tem exatamente as chaves de en, com os mesmos placeholders', () => {
  const en = flat(TABLES.en)
  for (const lang of LANGS) {
    const t = flat(TABLES[lang])
    assert.deepEqual(Object.keys(en).filter((k) => !(k in t)), [], `faltando em ${lang}`)
    assert.deepEqual(Object.keys(t).filter((k) => !(k in en)), [], `sobrando em ${lang}`)
    for (const [k, v] of Object.entries(t)) {
      assert.equal(typeof v, 'string', `${lang}.${k}`)
      assert.ok(String(v).trim().length > 0, `${lang}.${k} vazio`)
      assert.deepEqual(placeholders(v), placeholders(en[k]), `${lang}.${k} placeholders`)
    }
  }
})

test('resolveLang e pickLang: variantes regionais, auto e desconhecido', () => {
  assert.equal(resolveLang('pt-PT'), 'pt')
  assert.equal(resolveLang('en-GB'), 'en')
  assert.equal(resolveLang('zh-TW'), 'zh')
  assert.equal(resolveLang('ja_JP'), 'ja')
  assert.equal(resolveLang('tlh'), 'en')
  assert.equal(resolveLang(undefined), 'en')
  assert.equal(pickLang('auto', 'de-AT'), 'de')
  assert.equal(pickLang('fr', 'de-AT'), 'fr')
  assert.equal(pickLang('xx', 'ja'), 'ja')
  assert.equal(pickLang(undefined, 'es-MX'), 'es')
})

test('plural e tempo relativo pelo Intl', () => {
  assert.equal(strings('en').plural(TABLES.en.nRounds, 1), '1 round')
  assert.equal(strings('en').plural(TABLES.en.nRounds, 2), '2 rounds')
  assert.equal(strings('pt').plural(TABLES.pt.nRounds, 2), '2 rodadas')
  assert.equal(strings('fr').plural(TABLES.fr.nJobs, 0), '0 job')
  assert.equal(strings('ja').plural(TABLES.ja.nRounds, 3), '3 ラウンド')
  const now = Date.UTC(2026, 11, 29, 12)
  assert.match(strings('pt').ago(now - 2 * 60_000, now), /2 min/)
  assert.match(strings('en').ago(now - 3 * 3600_000, now), /3 hr/)
  assert.match(strings('de').ago(now - 2 * 60_000, now), /vor 2 Min/)
  assert.match(strings('ja').ago(now - 2 * 60_000, now), /2 分前/)
  assert.match(strings('zh').ago(now - 2 * 60_000, now), /2分钟前/)
  assert.equal(relativeTime(new Intl.RelativeTimeFormat('en', { numeric: 'auto' }), now - 2000, now), 'now')
})
