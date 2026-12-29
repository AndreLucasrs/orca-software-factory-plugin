// Monta os comandos `factory run` / `factory resume` que o painel manda para um terminal do Orca.
// Puro: sem fs, sem host. Todo valor vindo da pessoa (card, resposta, texto) passa por shellQuote.
import type { CommandInput } from '../protocol'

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

export class CommandError extends Error {
  code = 'invalid_params'
}

const need = (v: string | undefined, what: string): string => {
  const s = (v ?? '').trim()
  if (!s) throw new CommandError(`${what} é obrigatório`)
  return s
}

/** Os argumentos de `factory ...` (sem o prefixo do executável). */
export function factoryArgs(input: CommandInput, opts: { cardFile?: string } = {}): string[] {
  if (input.kind === 'run') {
    const type = need(input.type, 'O tipo')
    const card = opts.cardFile ?? need(input.card, 'O card')
    return ['run', '--type', type, '--card', card, '--repo', need(input.repo, 'O repo')]
  }
  const args = ['resume', need(input.job, 'O job'), '--repo', need(input.repo, 'O repo')]
  const answer = input.answer?.trim()
  const info = input.info?.trim()
  // Sem --answer nem --info: `factory resume <job>` tenta de novo a partir da etapa que falhou.
  if (answer) args.push('--answer', answer)
  if (info) args.push('--info', info)
  return args
}

/**
 * A linha que vai para o terminal: `cd <repo> && [setup &&] <factory> <args citados>`.
 * `factoryCommand` e `setupCommand` vêm das configurações do plugin e entram como estão (são
 * comandos de shell que a própria pessoa escreveu, como `node ~/fabrica/bin/factory.js`).
 */
export function terminalLine(
  input: CommandInput,
  cfg: { factoryCommand: string; setupCommand?: string },
  opts: { cardFile?: string } = {}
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
