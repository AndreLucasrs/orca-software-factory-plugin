// O painel com o worker trocado por respostas fixas (o job do sandbox).
import { assert, mockHost, mount, test } from 'orca/testing'
import * as panel from './panel'
import { detail, summarize } from './lib/jobs'
import { SANDBOX_FILES, sandboxJob } from '../test/fixtures'
import type { CommandInput } from './protocol'

const repo = '/repos/factory-sandbox'
const ctx = { repo, repoName: 'factory-sandbox', dirName: 'adicionar-capitalize-em-src-strings-js', mtimeMs: 1 }

// Os testes antigos rodam em pt-BR (o painel segue o idioma do Orca quando language = auto).
const PT = { locale: 'pt-BR' }

function requests(job: Record<string, unknown>, launched: CommandInput[] = [], language = 'auto') {
  return {
    'factory.overview': () => ({
      repos: [{ path: repo, name: 'factory-sandbox', workspaceId: 'ws0', initialized: true, jobCount: 1 }],
      jobs: [summarize(job, ctx)!],
      signature: `x${String(job.updatedAt)}${String(job.status)}`,
      errors: []
    }),
    'factory.job': () => detail(job, { ...ctx, files: SANDBOX_FILES }),
    'factory.config': () => ({ factoryCommand: 'factory', setupCommand: '', language }),
    'factory.preview': (input: CommandInput) => ({ line: `factory ${input.kind}`, display: `factory ${input.kind} ${input.kind === 'resume' ? input.answer ?? '' : ''}`.trim() }),
    'factory.launch': (input: CommandInput) => {
      launched.push(input)
      return { line: 'l', display: 'l', terminalId: 't', via: 'terminal.create' }
    },
    'factory.types': () => ({ types: [{ type: 'feature', file: 'f' }, { type: 'sustentacao', file: 's' }], source: 'cli' as const }),
    'factory.openArtifact': () => ({ ok: true, via: 'editor.open' }),
    'factory.openReport': () => ({ ok: true, via: 'orca browser tab create' })
  }
}

test('lista o job do sandbox e abre o detalhe com etapas e artefatos', async () => {
  const host = mockHost({ requests: requests(sandboxJob()) })
  const view = await mount(panel, { host, ...PT })
  assert.ok(view.find({ label: 'Adicionar capitalize em src/strings.js' }))
  assert.ok(view.find({ text: 'Aprovado' }))
  await view.press({ label: 'Adicionar capitalize em src/strings.js' })
  assert.deepEqual(view.rowsOf({ label: 'Etapas' }).length, 7)
  await view.press({ text: 'Abrir relatório (report.html)' })
  await view.press({ text: 'round-1/build.md' })
  assert.deepEqual(host.callsOf('plugin.request').map((c) => (c as { name: string }).name).filter((n) => n.startsWith('factory.open')), [
    'factory.openReport',
    'factory.openArtifact'
  ])
  assert.deepEqual(view.errors, [])
  assert.deepEqual(view.refusals, [])
  await view.unmount()
})

test('decisão pendente: botão por opção, confirma antes de mandar ao terminal', async () => {
  const launched: CommandInput[] = []
  const job = {
    ...sandboxJob(),
    status: 'escalated',
    reason: 'rodadas esgotadas',
    pending: { kind: 'decision', question: 'Aprovar mesmo assim?', options: ['approve', 'reject', 'another-round'] }
  }
  const view = await mount(panel, { ...PT, host: mockHost({ requests: requests(job, launched) }) })
  await view.press({ label: 'Adicionar capitalize em src/strings.js' })
  assert.ok(view.find({ text: 'Aprovar mesmo assim?' }))
  await view.press({ text: 'another-round' })
  assert.equal(launched.length, 0)
  assert.ok(view.find({ text: 'factory resume another-round' }))
  await view.press({ text: 'Rodar no terminal' })
  assert.deepEqual(launched, [{ kind: 'resume', repo, job: ctx.dirName, answer: 'another-round' }])
  assert.deepEqual(view.errors, [])
  await view.unmount()
})

test('needs_info: texto vira --info', async () => {
  const launched: CommandInput[] = []
  const job = { ...sandboxJob(), status: 'needs_info', reason: 'Qual o formato da saída?' }
  const view = await mount(panel, { ...PT, host: mockHost({ requests: requests(job, launched) }) })
  await view.press({ label: 'Adicionar capitalize em src/strings.js' })
  await view.type({ label: 'O que faltava' }, 'Saída em "Title case"; nada de $HOME')
  await view.press({ text: 'Retomar o job' })
  await view.press({ text: 'Rodar no terminal' })
  assert.deepEqual(launched, [{ kind: 'resume', repo, job: ctx.dirName, info: 'Saída em "Title case"; nada de $HOME' }])
  await view.unmount()
})

test('failed: tentar de novo roda factory resume sem resposta', async () => {
  const launched: CommandInput[] = []
  const view = await mount(panel, { ...PT, host: mockHost({ requests: requests({ ...sandboxJob(), status: 'failed', reason: 'gate falhou' }, launched) }) })
  await view.press({ label: 'Adicionar capitalize em src/strings.js' })
  await view.press({ text: 'Tentar de novo' })
  await view.press({ text: 'Rodar no terminal' })
  assert.deepEqual(launched, [{ kind: 'resume', repo, job: ctx.dirName }])
  await view.unmount()
})

test('novo job: repo, tipo e card', async () => {
  const launched: CommandInput[] = []
  const view = await mount(panel, { ...PT, host: mockHost({ requests: requests(sandboxJob(), launched) }) })
  await view.press({ label: 'Novo job' })
  await view.select({ label: 'Tipo' }, 'sustentacao')
  await view.type({ label: 'Card' }, 'Bug: capitalize quebra com string vazia\n\nPassos...')
  await view.press({ text: 'Começar job' })
  await view.press({ text: 'Rodar no terminal' })
  // Idioma dos artefatos: padrão = idioma da interface (pt) → vai --lang pt
  assert.deepEqual(launched, [{ kind: 'run', repo, type: 'sustentacao', card: 'Bug: capitalize quebra com string vazia\n\nPassos...', lang: 'pt' }])
  assert.deepEqual(view.errors, [])
  await view.unmount()
})

test('evento factory.show do worker abre o job', async () => {
  const view = await mount(panel, { ...PT, host: mockHost({ requests: requests(sandboxJob()) }) })
  await view.post('factory.show', { repo, id: ctx.dirName })
  await view.settled()
  assert.equal(view.rowsOf({ label: 'Etapas' }).length, 7)
  await view.post('factory.show', { view: 'list' })
  assert.ok(view.find({ label: 'Adicionar capitalize em src/strings.js' }))
  await view.unmount()
})

test('idioma: segue o locale do Orca (en, ja, de, zh-TW → zh, desconhecido → en)', async () => {
  const cases: [string, string, string][] = [
    ['en-US', 'Approved', '1 round'],
    ['ja-JP', '承認済み', '1 ラウンド'],
    ['de', 'Genehmigt', '1 Runde'],
    ['zh-TW', '已批准', '1 轮'],
    ['tlh', 'Approved', '1 round']
  ]
  for (const [locale, badge, rounds] of cases) {
    const view = await mount(panel, { locale, host: mockHost({ requests: requests(sandboxJob()) }) })
    try {
      assert.ok(view.find({ text: badge }), `${locale}: ${badge}`)
      assert.ok(view.find({ text: new RegExp(rounds) }), `${locale}: ${rounds}`)
      assert.deepEqual(view.errors, [])
    } finally {
      await view.unmount()
    }
  }
})

test('idioma: a configuração language força um idioma e o evento factory.config troca na hora', async () => {
  const view = await mount(panel, { locale: 'ja', host: mockHost({ requests: requests(sandboxJob(), [], 'de') }) })
  try {
    assert.ok(view.find({ text: 'Genehmigt' }))
    assert.ok(view.find({ label: 'Neuer Job' }))
    await view.post('factory.config', { factoryCommand: 'factory', setupCommand: '', language: 'fr' })
    assert.ok(view.find({ text: 'Approuvé' }))
    await view.post('factory.config', { factoryCommand: 'factory', setupCommand: '', language: 'auto' })
    assert.ok(view.find({ text: '承認済み' }))
  } finally {
    await view.unmount()
  }
})

test('novo job: idioma dos artefatos escolhido vai como lang; "padrão da fábrica" não manda lang', async () => {
  const launched: CommandInput[] = []
  const view = await mount(panel, { locale: 'en', host: mockHost({ requests: requests(sandboxJob(), launched) }) })
  try {
    await view.press({ label: 'New job' })
    assert.equal(view.valueOf({ label: 'Artifact language' }), 'en')
    await view.select({ label: 'Artifact language' }, 'ja')
    await view.type({ label: 'Card' }, 'Card A')
    await view.press({ text: 'Start job' })
    await view.press({ text: 'Run in terminal' })
    assert.deepEqual(launched[0], { kind: 'run', repo, type: 'feature', card: 'Card A', lang: 'ja' })
  } finally {
    await view.unmount()
  }
  const launched2: CommandInput[] = []
  const v2 = await mount(panel, { locale: 'en', host: mockHost({ requests: requests(sandboxJob(), launched2) }) })
  try {
    await v2.press({ label: 'New job' })
    await v2.select({ label: 'Artifact language' }, 'auto')
    await v2.type({ label: 'Card' }, 'Card B')
    await v2.press({ text: 'Start job' })
    await v2.press({ text: 'Run in terminal' })
    assert.deepEqual(launched2[0], { kind: 'run', repo, type: 'feature', card: 'Card B' })
  } finally {
    await v2.unmount()
  }
})

test('running com o processo morto: badge "Processo parou" e Retomar roda resume --force', async () => {
  const launched: CommandInput[] = []
  const job = { ...sandboxJob(), status: 'running', alive: false }
  const view = await mount(panel, { ...PT, host: mockHost({ requests: requests(job, launched) }) })
  try {
    assert.ok(view.find({ text: 'Processo parou' }))
    assert.ok(!view.find({ text: 'Rodando' }))
    await view.press({ label: 'Adicionar capitalize em src/strings.js' })
    assert.ok(view.find({ text: /^O processo parou/ }))
    await view.press({ text: 'Retomar' })
    await view.press({ text: 'Rodar no terminal' })
    assert.deepEqual(launched, [{ kind: 'resume', repo, job: ctx.dirName, force: true }])
  } finally {
    await view.unmount()
  }
  // running vivo continua "Rodando", sem Retomar
  const v2 = await mount(panel, { ...PT, host: mockHost({ requests: requests({ ...sandboxJob(), status: 'running', alive: true }) }) })
  try {
    assert.ok(v2.find({ text: 'Rodando' }))
    await v2.press({ label: 'Adicionar capitalize em src/strings.js' })
    assert.ok(!v2.find({ text: 'Retomar' }))
  } finally {
    await v2.unmount()
  }
})

test('depois de mandar resume, as ações do job travam até o updatedAt mudar ou passarem 30 s', async () => {
  const launched: CommandInput[] = []
  const job: Record<string, unknown> = { ...sandboxJob(), status: 'failed', reason: 'gate falhou' }
  const view = await mount(panel, { ...PT, host: mockHost({ requests: requests(job, launched) }) })
  const realNow = Date.now
  try {
    await view.press({ label: 'Adicionar capitalize em src/strings.js' })
    await view.press({ text: 'Tentar de novo' })
    await view.press({ text: 'Rodar no terminal' })
    assert.equal(launched.length, 1)
    assert.equal(view.find({ text: 'Tentar de novo', role: 'button' })?.disabled, true)
    assert.ok(view.find({ text: /As ações voltam/ }))
    // o mesmo refresh, sem mudança no job.json: continua travado
    await view.press({ label: 'Atualizar' })
    assert.equal(view.find({ text: 'Tentar de novo', role: 'button' })?.disabled, true)
    // o job.json mudou (a fábrica retomou): destrava
    job.updatedAt = '2026-12-29T12:00:00.000Z'
    await view.press({ label: 'Atualizar' })
    assert.equal(view.find({ text: 'Tentar de novo', role: 'button' })?.disabled, false)
    // trava de novo e deixa os 30 s passarem
    await view.press({ text: 'Tentar de novo' })
    await view.press({ text: 'Rodar no terminal' })
    assert.equal(launched.length, 2)
    assert.equal(view.find({ text: 'Tentar de novo', role: 'button' })?.disabled, true)
    const t0 = realNow()
    Date.now = () => t0 + 31_000
    await view.press({ label: 'Atualizar' })
    assert.equal(view.find({ text: 'Tentar de novo', role: 'button' })?.disabled, false)
  } finally {
    Date.now = realNow
    await view.unmount()
  }
})
