// Comandos que o painel manda ao terminal: a citação tem que sobreviver ao bash e ao zsh de verdade.
// Os shells só rodam `printf`, nunca a fábrica.
import { execFileSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { assert, test } from 'orca/testing'
import { displayLine, factoryArgs, infoNeedsFile, shellQuote, terminalLine } from './command'

const NASTY = [
  'simples',
  '',
  "it's",
  'Adicionar capitalize em src/strings.js',
  'linha 1\nlinha 2\n\n- critério com `crase` e $HOME e $(whoami) e "aspas"',
  "aspas 'simples' e \\barra\\ e !historico e !! e ${x}",
  'tab\taqui\r\ne controle \x01 fim',
  'acentuação: ação, pão, é, ü — travessão e emoji 🚀',
  ';|&<>*?[]{}~#'
]

const shells = () => ['/bin/bash', '/bin/zsh', '/bin/sh'].filter((s) => existsSync(s))

test('shellQuote devolve exatamente o texto original em bash, zsh e sh', () => {
  for (const sh of shells()) {
    for (const s of NASTY) {
      const q = shellQuote(s)
      if (sh === '/bin/sh' && q.startsWith("$'")) continue // $'..' não é POSIX; o terminal do Orca usa o shell da pessoa
      const out = execFileSync(sh, ['-c', `printf '%s' ${q}`], { encoding: 'utf8' })
      assert.equal(out, s, `${sh}: ${JSON.stringify(s)} -> ${q}`)
    }
  }
})

test('shellQuote: uma linha só, sem ! solto no $"..."', () => {
  for (const s of NASTY) {
    const q = shellQuote(s)
    assert.ok(!q.includes('\n'), q)
    if (q.startsWith("$'")) assert.ok(!q.includes('!'), q)
  }
  assert.equal(shellQuote('feature'), 'feature')
  assert.equal(shellQuote("it's"), `'it'\\''s'`)
  assert.equal(shellQuote(''), "''")
})

test('factory run: tipo, card e repo citados', () => {
  const card = "Título\n\nNão quebre o 'shell'; $(whoami) && echo oi"
  const line = terminalLine(
    { kind: 'run', repo: '/repos/factory sandbox', type: 'feature', card },
    { factoryCommand: 'factory', setupCommand: '' }
  )
  assert.equal(
    line,
    "cd '/repos/factory sandbox' && factory run --type feature $'--card=Título\\n\\nNão quebre o \\'shell\\'; $(whoami) && echo oi' --repo '/repos/factory sandbox'"
  )
  // O shell vê exatamente estes argumentos depois de `factory`
  for (const sh of ['/bin/bash', '/bin/zsh'].filter((s) => existsSync(s))) {
    const argv: string[] = execFileSync(sh, ['-c', line.replace(/^cd [^&]+&& factory/, "printf '%s\\0'")], { encoding: 'utf8' })
      .split('\0')
      .slice(0, -1)
    assert.deepEqual(argv, ['run', '--type', 'feature', `--card=${card}`, '--repo', '/repos/factory sandbox'])
  }
})

test('factory resume: --answer, --info e retry sem nada', () => {
  const cfg = { factoryCommand: 'node ~/fabrica/bin/factory.js', setupCommand: 'eval "$(fnm env)" && fnm use 24 >/dev/null' }
  assert.equal(
    terminalLine({ kind: 'resume', repo: '/repos/sandbox', job: 'meu-job', answer: 'another-round' }, cfg),
    'cd /repos/sandbox && eval "$(fnm env)" && fnm use 24 >/dev/null && node ~/fabrica/bin/factory.js resume meu-job --repo /repos/sandbox --answer=another-round'
  )
  assert.equal(
    terminalLine({ kind: 'resume', repo: '/r', job: 'j', info: 'faltou o critério: "x" > 2' }, { factoryCommand: 'factory' }),
    `cd /r && factory resume j --repo /r '--info=faltou o critério: "x" > 2'`
  )
  assert.deepEqual(factoryArgs({ kind: 'resume', repo: '/r', job: 'j' }), ['resume', 'j', '--repo', '/r'])
  assert.deepEqual(factoryArgs({ kind: 'resume', repo: '/r', job: 'j', answer: 'approve', info: '  ' }), [
    'resume', 'j', '--repo', '/r', '--answer=approve'
  ])
})

test('campos obrigatórios e card em arquivo', () => {
  assert.throws(() => factoryArgs({ kind: 'run', repo: '/r', type: 'feature', card: '   ' }), /cardRequired/)
  assert.throws(() => factoryArgs({ kind: 'run', repo: '/r', type: '', card: 'x' }), /typeRequired/)
  assert.throws(() => factoryArgs({ kind: 'resume', repo: '/r', job: '' }), /jobRequired/)
  assert.deepEqual(factoryArgs({ kind: 'run', repo: '/r', type: 't', card: 'muito longo' }, { cardFile: '/tmp/c.md' }), [
    'run', '--type', 't', '--card=/tmp/c.md', '--repo', '/r'
  ])
  assert.equal(terminalLine({ kind: 'resume', repo: '/r', job: 'j' }, { factoryCommand: '  ' }), 'cd /r && factory resume j --repo /r')
})

test('displayLine troca a pasta pessoal por ~', () => {
  assert.equal(displayLine('cd /home/eu/r && factory', '/home/eu'), 'cd ~/r && factory')
  assert.equal(displayLine('cd /r', undefined), 'cd /r')
})

test('valores que começam com "-" vão no formato --opção=valor e chegam inteiros ao parseArgs', async () => {
  const { parseArgs } = await import('node:util')
  const opts = { type: { type: 'string' }, card: { type: 'string' }, repo: { type: 'string' }, info: { type: 'string' }, answer: { type: 'string' }, lang: { type: 'string' }, force: { type: 'boolean' }, 'info-file': { type: 'string' } } as const
  const parse = (args: string[]) => parseArgs({ args, options: opts, allowPositionals: true, strict: true }).values
  const run = factoryArgs({ kind: 'run', repo: '/r', type: 'bug', card: '--help me: o botão some' })
  assert.equal(parse(run).card, '--help me: o botão some')
  const res = factoryArgs({ kind: 'resume', repo: '/r', job: 'j', info: '-x não é opção' })
  assert.equal(parse(res).info, '-x não é opção')
  // e o shell entrega a mesma palavra
  for (const sh of ['/bin/bash', '/bin/zsh'].filter((x) => existsSync(x))) {
    const line = terminalLine({ kind: 'run', repo: '/r', type: 'bug', card: "-v 'x'\nlinha 2" }, { factoryCommand: 'factory' })
    const argv = execFileSync(sh, ['-c', line.replace(/^cd [^&]+&& factory/, "printf '%s\\0'")], { encoding: 'utf8' }).split('\0').slice(0, -1)
    assert.equal(parse(argv).card, "-v 'x'\nlinha 2")
  }
})

test('info longa ou com quebra de linha vai por --info-file', () => {
  assert.equal(infoNeedsFile('curta'), false)
  assert.equal(infoNeedsFile('linha 1\nlinha 2'), true)
  assert.equal(infoNeedsFile('x'.repeat(4001)), true)
  assert.equal(infoNeedsFile(undefined), false)
  assert.deepEqual(factoryArgs({ kind: 'resume', repo: '/r', job: 'j', info: 'a\nb' }, { infoFile: '/tmp/i.md' }), [
    'resume', 'j', '--repo', '/r', '--info-file', '/tmp/i.md'
  ])
})

test('run --lang só quando escolhido, com código validado; resume --force', () => {
  assert.deepEqual(factoryArgs({ kind: 'run', repo: '/r', type: 't', card: 'c', lang: 'ja' }), [
    'run', '--type', 't', '--card=c', '--repo', '/r', '--lang', 'ja'
  ])
  assert.deepEqual(factoryArgs({ kind: 'run', repo: '/r', type: 't', card: 'c', lang: 'pt-BR' }).slice(-2), ['--lang', 'pt-BR'])
  assert.ok(!factoryArgs({ kind: 'run', repo: '/r', type: 't', card: 'c' }).includes('--lang'))
  assert.throws(() => factoryArgs({ kind: 'run', repo: '/r', type: 't', card: 'c', lang: 'en; rm -rf ~' }), /badLangCode/)
  assert.deepEqual(factoryArgs({ kind: 'resume', repo: '/r', job: 'j', force: true }), ['resume', 'j', '--repo', '/r', '--force'])
})

test('--ui-lang vai em run, resume e init; código fora da lista é recusado', () => {
  assert.deepEqual(factoryArgs({ kind: 'run', repo: '/r', type: 't', card: 'c', lang: 'pt', uiLang: 'en' }), [
    'run', '--type', 't', '--card=c', '--repo', '/r', '--lang', 'pt', '--ui-lang', 'en'
  ])
  assert.deepEqual(factoryArgs({ kind: 'resume', repo: '/r', job: 'j', answer: 'approve', uiLang: 'ja' }), [
    'resume', 'j', '--repo', '/r', '--answer=approve', '--ui-lang', 'ja'
  ])
  assert.deepEqual(factoryArgs({ kind: 'init', repo: '/r' }), ['init', '/r'])
  assert.throws(() => factoryArgs({ kind: 'init', repo: '/r', uiLang: 'en;id' }), /badUiLang/)
  assert.throws(() => factoryArgs({ kind: 'init', repo: '  ' }), /repoRequired/)
})

test('factory init: cd no repo, setup, init <repo> citado; o shell entrega o caminho inteiro', () => {
  const repo = "/repos/meu repo $(x) 'q'"
  const line = terminalLine({ kind: 'init', repo, uiLang: 'fr' }, { factoryCommand: 'factory', setupCommand: 'eval "$(fnm env)"' })
  assert.equal(line, `cd '/repos/meu repo $(x) '\\''q'\\''' && eval "$(fnm env)" && factory init '/repos/meu repo $(x) '\\''q'\\''' --ui-lang fr`)
  for (const sh of ['/bin/bash', '/bin/zsh'].filter((x) => existsSync(x))) {
    const argv: string[] = execFileSync(sh, ['-c', line.replace(/^.*&& factory/, "printf '%s\\0'")], { encoding: 'utf8' }).split('\0').slice(0, -1)
    assert.deepEqual(argv, ['init', repo, '--ui-lang', 'fr'])
  }
})
