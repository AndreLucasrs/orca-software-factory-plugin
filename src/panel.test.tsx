// O painel com o worker trocado por respostas fixas (o job do sandbox).
import { assert, mockHost, mount, test } from 'orca/testing'
import * as panel from './panel'
import { detail, summarize } from './lib/jobs'
import { SANDBOX_FILES, sandboxJob } from '../test/fixtures'
import type { CommandInput } from './protocol'

const repo = '/repos/factory-sandbox'
const ctx = { repo, repoName: 'factory-sandbox', dirName: 'adicionar-capitalize-em-src-strings-js', mtimeMs: 1 }

function requests(job: Record<string, unknown>, launched: CommandInput[] = []) {
  const s = summarize(job, ctx)!
  return {
    'factory.overview': () => ({
      repos: [{ path: repo, name: 'factory-sandbox', workspaceId: 'ws0', initialized: true, jobCount: 1 }],
      jobs: [s],
      signature: 'x',
      errors: []
    }),
    'factory.job': () => detail(job, { ...ctx, files: SANDBOX_FILES }),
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
  const view = await mount(panel, { host })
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
  const view = await mount(panel, { host: mockHost({ requests: requests(job, launched) }) })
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
  const view = await mount(panel, { host: mockHost({ requests: requests(job, launched) }) })
  await view.press({ label: 'Adicionar capitalize em src/strings.js' })
  await view.type({ label: 'O que faltava' }, 'Saída em "Title case"; nada de $HOME')
  await view.press({ text: 'Retomar o job' })
  await view.press({ text: 'Rodar no terminal' })
  assert.deepEqual(launched, [{ kind: 'resume', repo, job: ctx.dirName, info: 'Saída em "Title case"; nada de $HOME' }])
  await view.unmount()
})

test('failed: tentar de novo roda factory resume sem resposta', async () => {
  const launched: CommandInput[] = []
  const view = await mount(panel, { host: mockHost({ requests: requests({ ...sandboxJob(), status: 'failed', reason: 'gate falhou' }, launched) }) })
  await view.press({ label: 'Adicionar capitalize em src/strings.js' })
  await view.press({ text: 'Tentar de novo' })
  await view.press({ text: 'Rodar no terminal' })
  assert.deepEqual(launched, [{ kind: 'resume', repo, job: ctx.dirName }])
  await view.unmount()
})

test('novo job: repo, tipo e card', async () => {
  const launched: CommandInput[] = []
  const view = await mount(panel, { host: mockHost({ requests: requests(sandboxJob(), launched) }) })
  await view.press({ label: 'Novo job' })
  await view.select({ label: 'Tipo' }, 'sustentacao')
  await view.type({ label: 'Card' }, 'Bug: capitalize quebra com string vazia\n\nPassos...')
  await view.press({ text: 'Começar job' })
  await view.press({ text: 'Rodar no terminal' })
  assert.deepEqual(launched, [{ kind: 'run', repo, type: 'sustentacao', card: 'Bug: capitalize quebra com string vazia\n\nPassos...' }])
  assert.deepEqual(view.errors, [])
  await view.unmount()
})

test('evento factory.show do worker abre o job', async () => {
  const view = await mount(panel, { host: mockHost({ requests: requests(sandboxJob()) }) })
  await view.post('factory.show', { repo, id: ctx.dirName })
  await view.settled()
  assert.equal(view.rowsOf({ label: 'Etapas' }).length, 7)
  await view.post('factory.show', { view: 'list' })
  assert.ok(view.find({ label: 'Adicionar capitalize em src/strings.js' }))
  await view.unmount()
})
