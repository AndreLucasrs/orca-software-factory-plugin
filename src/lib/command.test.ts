// Comandos que o painel manda ao terminal: a citação tem que sobreviver ao bash e ao zsh de verdade.
// Os shells só rodam `printf`, nunca a fábrica.
import { execFileSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { assert, test } from 'orca/testing'
import { displayLine, factoryArgs, shellQuote, terminalLine } from './command'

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
    "cd '/repos/factory sandbox' && factory run --type feature --card $'Título\\n\\nNão quebre o \\'shell\\'; $(whoami) && echo oi' --repo '/repos/factory sandbox'"
  )
  // O shell vê exatamente estes argumentos depois de `factory`
  for (const sh of ['/bin/bash', '/bin/zsh'].filter((s) => existsSync(s))) {
    const argv: string[] = execFileSync(sh, ['-c', line.replace(/^cd [^&]+&& factory/, "printf '%s\\0'")], { encoding: 'utf8' })
      .split('\0')
      .slice(0, -1)
    assert.deepEqual(argv, ['run', '--type', 'feature', '--card', card, '--repo', '/repos/factory sandbox'])
  }
})

test('factory resume: --answer, --info e retry sem nada', () => {
  const cfg = { factoryCommand: 'node ~/fabrica/bin/factory.js', setupCommand: 'eval "$(fnm env)" && fnm use 24 >/dev/null' }
  assert.equal(
    terminalLine({ kind: 'resume', repo: '/repos/sandbox', job: 'meu-job', answer: 'another-round' }, cfg),
    'cd /repos/sandbox && eval "$(fnm env)" && fnm use 24 >/dev/null && node ~/fabrica/bin/factory.js resume meu-job --repo /repos/sandbox --answer another-round'
  )
  assert.equal(
    terminalLine({ kind: 'resume', repo: '/r', job: 'j', info: 'faltou o critério: "x" > 2' }, { factoryCommand: 'factory' }),
    `cd /r && factory resume j --repo /r --info 'faltou o critério: "x" > 2'`
  )
  assert.deepEqual(factoryArgs({ kind: 'resume', repo: '/r', job: 'j' }), ['resume', 'j', '--repo', '/r'])
  assert.deepEqual(factoryArgs({ kind: 'resume', repo: '/r', job: 'j', answer: 'approve', info: '  ' }), [
    'resume', 'j', '--repo', '/r', '--answer', 'approve'
  ])
})

test('campos obrigatórios e card em arquivo', () => {
  assert.throws(() => factoryArgs({ kind: 'run', repo: '/r', type: 'feature', card: '   ' }), /card/)
  assert.throws(() => factoryArgs({ kind: 'run', repo: '/r', type: '', card: 'x' }), /tipo/)
  assert.throws(() => factoryArgs({ kind: 'resume', repo: '/r', job: '' }), /job/)
  assert.deepEqual(factoryArgs({ kind: 'run', repo: '/r', type: 't', card: 'muito longo' }, { cardFile: '/tmp/c.md' }), [
    'run', '--type', 't', '--card', '/tmp/c.md', '--repo', '/r'
  ])
  assert.equal(terminalLine({ kind: 'resume', repo: '/r', job: 'j' }, { factoryCommand: '  ' }), 'cd /r && factory resume j --repo /r')
})

test('displayLine troca a pasta pessoal por ~', () => {
  assert.equal(displayLine('cd /home/eu/r && factory', '/home/eu'), 'cd ~/r && factory')
  assert.equal(displayLine('cd /r', undefined), 'cd /r')
})
