// Monta os comandos `factory run` / `factory resume` que o painel manda para um terminal do Orca.
// Puro: sem fs, sem host. Todo valor vindo da pessoa (card, resposta, texto) passa por shellQuote.
import type { CommandInput, WorkerErrorKey } from '../protocol'

const SAFE = /^[A-Za-z0-9_@%+=:,./-]+$/

/**
 * Cita um valor para sh/bash/zsh como UMA palavra, numa linha só.
 * - Só caracteres seguros: vai como está.
 * - Sem quebras de linha nem controles: aspas simples ('it'\''s').
 * - Com quebra de linha ou controle: ANSI-C $'...' (bash e zsh), para o comando continuar numa
 *   linha só quando é digitado no terminal. `!` vira \x21 para nenhuma expansão de histórico pegar.
 */
export function shellQuote(value: string): string {
  const s = String(value)
  if (s !== '' && SAFE.test(s)) return s
  // eslint-disable-next-line no-control-regex
  if (!/[\x00-\x1f\x7f]/.test(s)) return `'${s.replaceAll("'", `'\\''`)}'`
  let out = "$'"
  for (const ch of s) {
    const c = ch.codePointAt(0)!
    if (ch === '\\') out += '\\\\'
    else if (ch === "'") out += "\\'"
    else if (ch === '!') out += '\\x21'
    else if (ch === '\n') out += '\\n'
    else if (ch === '\t') out += '\\t'
    else if (ch === '\r') out += '\\r'
    else if (c < 0x20 || c === 0x7f) out += `\\x${c.toString(16).padStart(2, '0')}`
    else out += ch
  }
  return out + "'"
}

/** A bad input: `key` and `params` are what the panel translates (src/lib/errors.ts). */
export class CommandError extends Error {
  code = 'invalid_params'
  constructor(
    readonly key: WorkerErrorKey,
    readonly params?: Record<string, string>
  ) {
    super(params ? `${key}: ${Object.values(params).join(', ')}` : key)
  }
}

const need = (v: string | undefined, key: WorkerErrorKey): string => {
  const s = (v ?? '').trim()
  if (!s) throw new CommandError(key)
  return s
}

/** Código de idioma aceito em --lang: BCP-47 simples (pt, pt-BR, zh-Hans-CN...). */
export const LANG_CODE = /^[A-Za-z]{2,3}(-[A-Za-z0-9]{2,8})*$/

export type ArgFiles = { cardFile?: string; infoFile?: string }

/** As entradas que viram `factory ...` (o install vira `npm install -g`, em src/lib/setup.ts). */
export type FactoryInput = Exclude<CommandInput, { kind: 'install' }>

/** Idiomas de interface do CLI (`--ui-lang`); outro código não vai para a linha. */
export const UI_LANGS = ['pt', 'en', 'es', 'de', 'fr', 'zh', 'ja']

function withUiLang(args: string[], uiLang: string | undefined): string[] {
  const l = uiLang?.trim()
  if (!l) return args
  if (!UI_LANGS.includes(l)) throw new CommandError('badUiLang', { lang: l })
  return [...args, '--ui-lang', l]
}

/**
 * Os argumentos de `factory ...` (sem o prefixo do executável).
 * Card, info e answer vão no formato `--opção=valor`: um valor que começa com "-" seria lido como
 * outra opção pelo parseArgs (strict) da fábrica.
 */
export function factoryArgs(input: FactoryInput, opts: ArgFiles = {}): string[] {
  if (input.kind === 'init') return withUiLang(['init', need(input.repo, 'repoRequired')], input.uiLang)
  if (input.kind === 'run') {
    const type = need(input.type, 'typeRequired')
    const card = opts.cardFile ?? need(input.card, 'cardRequired')
    const args = ['run', '--type', type, `--card=${card}`, '--repo', need(input.repo, 'repoRequired')]
    const lang = input.lang?.trim()
    if (lang) {
      if (!LANG_CODE.test(lang)) throw new CommandError('badLangCode', { lang })
      args.push('--lang', lang)
    }
    return withUiLang(args, input.uiLang)
  }
  const args = ['resume', need(input.job, 'jobRequired'), '--repo', need(input.repo, 'repoRequired')]
  const answer = input.answer?.trim()
  const info = input.info?.trim()
  // Sem --answer nem --info: `factory resume <job>` tenta de novo a partir da etapa que falhou.
  if (answer) args.push(`--answer=${answer}`)
  if (opts.infoFile) args.push('--info-file', opts.infoFile)
  else if (info) args.push(`--info=${info}`)
  if (input.force) args.push('--force')
  return withUiLang(args, input.uiLang)
}

/** Info longa ou com quebra de linha vai por arquivo (`--info-file`), como o card longo. */
export function infoNeedsFile(info: string | undefined): boolean {
  const s = info?.trim() ?? ''
  return s.length > INLINE_INFO_LIMIT || /[\r\n]/.test(s)
}

/**
 * A linha que vai para o terminal: `cd <repo> && [setup &&] <factory> <args citados>`.
 * `factoryCommand` e `setupCommand` vêm das configurações do plugin e entram como estão (são
 * comandos de shell que a própria pessoa escreveu, como `node ~/fabrica/bin/factory.js`).
 */
export function terminalLine(
  input: FactoryInput,
  cfg: { factoryCommand: string; setupCommand?: string },
  opts: ArgFiles = {}
): string {
  const exe = cfg.factoryCommand.trim() || 'factory'
  const args = factoryArgs(input, opts).map(shellQuote).join(' ')
  const parts = [`cd ${shellQuote(input.repo)}`]
  const setup = cfg.setupCommand?.trim()
  if (setup) parts.push(setup)
  parts.push(`${exe} ${args}`)
  return parts.join(' && ')
}

/** Para mostrar na tela: troca a pasta pessoal por ~ (não vai para o terminal). */
export function displayLine(line: string, home: string | undefined): string {
  if (!home || home === '/') return line
  return line.split(home).join('~')
}

/** Cards maiores que isto vão para um arquivo temporário (`--card <arquivo>`, que a fábrica aceita). */
export const INLINE_CARD_LIMIT = 4000
/** Infos maiores que isto (ou com quebra de linha) vão para `--info-file <arquivo>`. */
export const INLINE_INFO_LIMIT = 4000
