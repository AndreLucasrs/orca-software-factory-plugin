// O worker de verdade (src/worker.ts) sobre um host falso e um repo temporário com o job do sandbox.
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { hostname, tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, assert, mockHost, mountWorker, test } from 'orca/testing'
import * as main from './worker'
import { sandboxJob } from '../test/fixtures'

const JOB = 'adicionar-capitalize-em-src-strings-js'
const dirs: string[] = []

function makeRepo(name: string, job?: Record<string, unknown>, id = JOB): string {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'sf-plugin-')))
  dirs.push(root)
  const repo = join(root, name)
  mkdirSync(join(repo, 'factory', 'jobs'), { recursive: true })
  writeFileSync(join(repo, 'factory', 'checks.sh'), '#!/bin/bash\n')
  if (job) {
    const dir = join(repo, 'factory', 'jobs', id)
    mkdirSync(join(dir, 'round-1'), { recursive: true })
    mkdirSync(join(dir, '.tasks'), { recursive: true })
    writeFileSync(join(dir, 'job.json'), JSON.stringify({ ...job, jobDir: dir }))
    for (const f of ['intake.md', 'spec.md', 'decision.md', 'report.html', 'round-1/build.md', 'round-1/gate.txt', 'round-1/review-reviewer-code.md', '.tasks/01-intake.md'])
      writeFileSync(join(dir, f), `# ${f}\n`)
  }
  return repo
}

function host(repos: string[], extra: Record<string, unknown> = {}) {
  return mockHost({
    results: {
      'project.list': {
        projects: [
          ...repos.map((p, i) => ({ id: `p${i}`, name: p.split('/').pop(), kind: 'git', hostId: 'local', path: p })),
          { id: 'outro', name: 'sem-fabrica', kind: 'git', hostId: 'local', path: '/nao/existe' }
        ],
        truncated: false
      },
      'workspace.list': {
        workspaces: repos.map((p, i) => ({ id: `ws${i}`, kind: 'worktree', name: 'main', path: p, branch: 'main', hostId: 'local' })),
        truncated: false
      },
      'terminal.create': () => ({ terminalId: 'term-1' }),
      'terminal.focus': () => ({ focused: true }),
      'editor.open': () => ({ opened: true }),
      'workspace.open': () => ({ opened: true }),
      ...extra
    },
    settings: { factoryCommand: 'factory', setupCommand: '' }
  })
}

afterEach(() => {
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true })
})

test('overview: lista os repos com a fábrica e os jobs, mais novo primeiro', async () => {
  const older = { ...sandboxJob(), id: 'job-antigo', title: 'Antigo', updatedAt: '2026-12-01T00:00:00.000Z' }
  const repo = makeRepo('factory-sandbox', sandboxJob())
  const dir = join(repo, 'factory', 'jobs', 'job-antigo')
  mkdirSync(dir)
  writeFileSync(join(dir, 'job.json'), JSON.stringify(older))
  mkdirSync(join(repo, 'factory', 'jobs', 'sem-job-json')) // formato antigo: ignorado
  const h = host([repo])
  const w = await mountWorker(main, { host: h })
  const o = await w.request('factory.overview')
  assert.deepEqual(o.repos.map((r) => [r.name, r.initialized, r.jobCount, r.workspaceId]), [['factory-sandbox', true, 2, 'ws0']])
  assert.deepEqual(o.jobs.map((j) => j.id), [JOB, 'job-antigo'])
  assert.equal(o.jobs[0].statusLabel, 'Aprovado')
  assert.deepEqual(o.errors, [])
  // A assinatura muda quando um job.json muda
  const sig = o.signature
  writeFileSync(join(dir, 'job.json'), JSON.stringify({ ...older, status: 'failed', updatedAt: '2026-12-30T00:00:00.000Z' }))
  const o2 = await w.request('factory.overview')
  assert.notEqual(o2.signature, sig)
  assert.equal(o2.jobs[0].id, 'job-antigo')
  assert.deepEqual(w.refusals, [])
  await w.deactivate()
})

test('job: detalhe com artefatos existentes, sem .tasks', async () => {
  const repo = makeRepo('factory-sandbox', sandboxJob())
  const w = await mountWorker(main, { host: host([repo]) })
  const d = (await w.request('factory.job', { repo, id: JOB }))!
  assert.equal(d.stages.length, 7)
  assert.equal(d.report, 'report.html')
  assert.deepEqual(d.artifacts, ['intake.md', 'spec.md', 'round-1/build.md', 'round-1/gate.txt', 'round-1/review-reviewer-code.md', 'decision.md'])
  assert.equal(d.stages[6].artifact, null) // narrative.md não existe nesta cópia
  await assert.rejects(w.request('factory.job', { repo, id: '../../etc' }), /badJobId/)
  await assert.rejects(w.request('factory.job', { repo: '/nao/aberto', id: JOB }), /repoNotOpen/)
  await w.deactivate()
})

test('openArtifact: editor.open no workspace do repo, caminho relativo; nada fora da pasta do job', async () => {
  const repo = makeRepo('factory-sandbox', sandboxJob())
  const h = host([repo])
  const w = await mountWorker(main, { host: h })
  const r = await w.request('factory.openArtifact', { repo, id: JOB, path: 'round-1/build.md' })
  assert.deepEqual(r, { ok: true, via: 'editor.open' })
  assert.deepEqual(h.callsOf('editor.open'), [{ workspaceId: 'ws0', path: `factory/jobs/${JOB}/round-1/build.md` }])
  await assert.rejects(w.request('factory.openArtifact', { repo, id: JOB, path: '../../../checks.sh' }), /artifactNotFound/)
  await w.deactivate()
})

test('preview e launch: decisão vira factory resume --answer num terminal do Orca no repo', async () => {
  const job = {
    ...sandboxJob(),
    status: 'escalated',
    pending: { kind: 'decision', question: 'Aprovar?', options: ['approve', 'reject', 'another-round'] },
    orca: { runId: 'run_x', gates: [{ id: 'gate_1', question: 'Aprovar?', options: ['approve', 'reject', 'another-round'] }] }
  }
  const repo = makeRepo('factory sandbox', job)
  const h = host([repo])
  const w = await mountWorker(main, { host: h })
  const expected = `cd '${repo}' && factory resume ${JOB} --repo '${repo}' --answer=another-round`
  const p = await w.request('factory.preview', { kind: 'resume', repo, job: JOB, answer: 'another-round' })
  assert.equal(p.line, expected)
  assert.equal(h.callsOf('terminal.create').length, 0) // preview não abre terminal
  const l = await w.request('factory.launch', { kind: 'resume', repo, job: JOB, answer: 'another-round' })
  assert.equal(l.via, 'terminal.create')
  assert.equal(l.terminalId, 'term-1')
  assert.deepEqual(h.callsOf('terminal.create'), [{ workspaceId: 'ws0', title: `factory resume ${JOB}`, command: expected }])
  assert.deepEqual(h.callsOf('terminal.focus'), [{ terminalId: 'term-1' }])
  // Resposta fora das opções não vira comando
  await assert.rejects(w.request('factory.preview', { kind: 'resume', repo, job: JOB, answer: 'rm' }), /badAnswer/)
  await w.deactivate()
})

test('launch de factory run: card com aspas e quebras, comando configurado', async () => {
  const repo = makeRepo('factory-sandbox')
  const h = host([repo])
  const w = await mountWorker(main, { host: h })
  await w.request('factory.config', { factoryCommand: 'node ~/fabrica/bin/factory.js', setupCommand: 'eval "$(fnm env)" && fnm use 24 >/dev/null' })
  const card = "Título do card\n\nCritério: 'x' e $(whoami)"
  await w.request('factory.launch', { kind: 'run', repo, type: 'feature', card })
  const [call] = h.callsOf('terminal.create') as { command: string }[]
  assert.equal(
    call.command,
    `cd ${repo} && eval "$(fnm env)" && fnm use 24 >/dev/null && node ~/fabrica/bin/factory.js run --type feature $'--card=Título do card\\n\\nCritério: \\'x\\' e $(whoami)' --repo ${repo}`
  )
  await w.deactivate()
})

test('card grande vai para um arquivo temporário', async () => {
  const repo = makeRepo('factory-sandbox')
  const h = host([repo])
  const w = await mountWorker(main, { host: h })
  const card = 'Card grande\n' + 'x'.repeat(5000)
  const p = await w.request('factory.preview', { kind: 'run', repo, type: 'feature', card })
  const m = /--card=(\S+card-\d+-\w+\.md)/.exec(p.line)
  assert.ok(m, p.line)
  assert.equal(readFileSync(m![1], 'utf8'), card)
  rmSync(m![1])
  await w.deactivate()
})

test('types: sem o CLI, lê as fábricas do repo e a pasta embutida registrada nos jobs', async () => {
  const builtin = realpathSync(mkdtempSync(join(tmpdir(), 'sf-factories-')))
  dirs.push(builtin)
  writeFileSync(join(builtin, 'feature.json'), '{}')
  writeFileSync(join(builtin, 'sustentacao.json'), '{}')
  const repo = makeRepo('factory-sandbox', { ...sandboxJob(), factory: { id: 'feature', file: join(builtin, 'feature.json') } })
  mkdirSync(join(repo, 'factory', 'factories'))
  writeFileSync(join(repo, 'factory', 'factories', 'spike.json'), '{}')
  const w = await mountWorker(main, { host: host([repo]) })
  await w.request('factory.config', { factoryCommand: 'false' }) // o CLI "falha": cai na leitura das pastas
  const r = await w.request('factory.types', { repo })
  assert.equal(r.source, 'files')
  assert.deepEqual(r.types.map((t) => t.type), ['feature', 'spike', 'sustentacao'])
  assert.equal(r.cliError?.key, 'listFailed')
  assert.equal(r.cliError?.params?.code, '1')
  await w.deactivate()
})

test('show: valida o job e avisa os painéis abertos', async () => {
  const repo = makeRepo('factory-sandbox', sandboxJob())
  const w = await mountWorker(main, { host: host([repo]) })
  assert.deepEqual(await w.request('factory.show', { repo, id: JOB }), { posted: true })
  assert.deepEqual(await w.request('factory.show', { view: 'new' }), { posted: true })
  assert.deepEqual(w.posts, [
    { event: 'factory.show', payload: { repo, id: JOB } },
    { event: 'factory.show', payload: { view: 'new' } }
  ])
  await assert.rejects(w.request('factory.show', { repo, id: 'nao-existe' }), /jobNotFound/)
  await w.deactivate()
})

test('info com quebra de linha ou longa vai por --info-file; curta vai inline com =', async () => {
  const repo = makeRepo('factory-sandbox', { ...sandboxJob(), status: 'needs_info' })
  const w = await mountWorker(main, { host: host([repo]) })
  const info = 'linha 1\n- linha 2 começa com hífen'
  const p = await w.request('factory.preview', { kind: 'resume', repo, job: JOB, info })
  const m = / --info-file (\S+info-\d+-\w+\.md)$/.exec(p.line)
  assert.ok(m, p.line)
  assert.equal(readFileSync(m![1], 'utf8'), info)
  rmSync(m![1])
  const long = await w.request('factory.preview', { kind: 'resume', repo, job: JOB, info: 'y'.repeat(4500) })
  assert.match(long.line, / --info-file \S+info-/)
  rmSync(/--info-file (\S+)/.exec(long.line)![1])
  const short = await w.request('factory.preview', { kind: 'resume', repo, job: JOB, info: '-x só uma linha' })
  assert.ok(short.line.endsWith(`'--info=-x só uma linha'`), short.line)
  await w.deactivate()
})

test('job running com o processo morto: alive false na lista e no detalhe; resume --force', async () => {
  const dead = { ...sandboxJob(), status: 'running', process: { pid: 2 ** 22 + 12345, host: hostname(), startedAt: '2026-12-01T00:00:00Z' } }
  const repo = makeRepo('factory-sandbox', dead)
  const w = await mountWorker(main, { host: host([repo]) })
  const o = await w.request('factory.overview')
  assert.equal(o.jobs[0].alive, false)
  const d = await w.request('factory.job', { repo, id: JOB })
  assert.equal(d!.alive, false)
  const p = await w.request('factory.preview', { kind: 'resume', repo, job: JOB, force: true })
  assert.ok(p.line.endsWith(`resume ${JOB} --repo ${repo} --force`), p.line)
  await w.deactivate()
  // processo vivo (este) e de outra máquina contam como vivos
  const mine = makeRepo('vivo', { ...sandboxJob(), status: 'running', process: { pid: process.pid, host: hostname() } })
  const other = makeRepo('outra', { ...sandboxJob(), status: 'running', process: { pid: 2 ** 22 + 12345, host: 'outra-maquina' } })
  const w2 = await mountWorker(main, { host: host([mine, other]) })
  const o2 = await w2.request('factory.overview')
  assert.deepEqual(o2.jobs.map((j) => j.alive), [true, true])
  await w2.deactivate()
  // com heartbeat: outra máquina com batida velha parou; com batida recente segue viva
  const iso = (s: number) => new Date(Date.now() - s * 1000).toISOString()
  const stale = makeRepo('velha', { ...sandboxJob(), status: 'running', process: { pid: 1, host: 'outra-maquina', heartbeatAt: iso(300) } })
  const fresh = makeRepo('recente', { ...sandboxJob(), status: 'running', process: { pid: 1, host: 'outra-maquina', heartbeatAt: iso(20) } })
  const w3 = await mountWorker(main, { host: host([stale, fresh]) })
  const o3 = await w3.request('factory.overview')
  assert.deepEqual(Object.fromEntries(o3.jobs.map((j) => [j.repoName, j.alive])), { velha: false, recente: true })
  assert.equal((await w3.request('factory.job', { repo: stale, id: JOB }))!.alive, false)
  await w3.deactivate()
})

test('listError: sem resposta no prazo, saída com erro, saída sem tipos', () => {
  assert.deepEqual(main.listError({ ok: false, code: null, timedOut: true, stdout: '', stderr: 'killed' }, 20_000), { key: 'listTimeout', params: { seconds: '20' } })
  assert.deepEqual(main.listError({ ok: false, code: 2, timedOut: false, stdout: '', stderr: 'a\nUnknown command: list' }, 20_000), {
    key: 'listFailed',
    params: { code: '2', detail: 'Unknown command: list' }
  })
  assert.deepEqual(main.listError({ ok: true, code: 0, timedOut: false, stdout: 'usage', stderr: '' }, 20_000), { key: 'listBadOutput', params: { detail: 'usage' } })
})

test('config: language com default auto, valida o código e avisa os painéis', async () => {
  const repo = makeRepo('factory-sandbox')
  const w = await mountWorker(main, { host: host([repo]) })
  assert.equal((await w.request('factory.config')).language, 'auto')
  assert.equal((await w.request('factory.config', { language: 'ja' })).language, 'ja')
  await assert.rejects(w.request('factory.config', { language: 'tlh' }), /badLanguage/)
  assert.equal((await w.request('factory.config', { language: 'auto' })).language, 'auto')
  await w.deactivate()
})

test('run com --lang escolhido no painel', async () => {
  const repo = makeRepo('factory-sandbox')
  const w = await mountWorker(main, { host: host([repo]) })
  const p = await w.request('factory.preview', { kind: 'run', repo, type: 'feature', card: 'Card', lang: 'de' })
  assert.equal(p.line, `cd ${repo} && factory run --type feature --card=Card --repo ${repo} --lang de`)
  await w.deactivate()
})

test('init e install: preview com --ui-lang; init no repo, install sem repo; overview lista os projetos', async () => {
  const fresh = realpathSync(mkdtempSync(join(tmpdir(), 'sf-plugin-')))
  dirs.push(fresh)
  const repo = join(fresh, 'novo repo')
  mkdirSync(repo)
  const h = host([repo])
  const w = await mountWorker(main, { host: h })
  const o = await w.request('factory.overview')
  assert.deepEqual(o.repos, [])
  assert.deepEqual(o.projects.map((p) => [p.name, p.initialized]), [['novo repo', false], ['sem-fabrica', false]])
  const init = await w.request('factory.launch', { kind: 'init', repo, uiLang: 'es' })
  assert.equal(init.line, `cd '${repo}' && factory init '${repo}' --ui-lang es`)
  assert.deepEqual(h.callsOf('terminal.create').at(-1), { workspaceId: 'ws0', title: 'factory init novo repo', command: init.line })
  // só projetos do Orca
  await assert.rejects(w.request('factory.preview', { kind: 'init', repo: '/tmp/qualquer' }), /repoNotOpen/)
  await w.request('factory.config', { setupCommand: 'eval "$(fnm env)" && fnm use 24 >/dev/null' })
  const inst = await w.request('factory.launch', { kind: 'install', tool: 'delivery-lens' })
  assert.equal(inst.line, `eval "$(fnm env)" && fnm use 24 >/dev/null && npm install -g 'github:AndreLucasrs/delivery-lens#5cf3f328e6f50459de5b3c508f6913ec583e61d1'`)
  assert.deepEqual(h.callsOf('terminal.create').at(-1), { workspaceId: 'ws0', title: 'npm install -g delivery-lens', command: inst.line })
  await assert.rejects(w.request('factory.preview', { kind: 'install', tool: 'left-pad' } as never), /badTool/)
  // depois do factory init (checks.sh), o repo entra em repos e a assinatura muda
  mkdirSync(join(repo, 'factory'))
  writeFileSync(join(repo, 'factory', 'checks.sh'), '#!/bin/bash\n')
  const o2 = await w.request('factory.overview')
  assert.equal(o2.repos.length, 1)
  assert.notEqual(o2.signature, o.signature)
  await w.deactivate()
})

test('setup: roda os scripts com o comando configurado e lê a orquestração pelo CLI do Orca', async () => {
  const bin = realpathSync(mkdtempSync(join(tmpdir(), 'sf-bin-')))
  dirs.push(bin)
  const fake = join(bin, 'fake-factory')
  writeFileSync(fake, '#!/bin/sh\necho "factory — usage"\n')
  chmodSync(fake, 0o755)
  const orca = join(bin, 'fake-orca')
  writeFileSync(orca, '#!/bin/sh\necho \'{"ok":false,"error":{"code":"orchestration_disabled","message":"Enable orchestration in Settings → Experimental"}}\'\nexit 1\n')
  chmodSync(orca, 0o755)
  const prev = process.env.ORCA_CLI
  process.env.ORCA_CLI = orca
  const w = await mountWorker(main, { host: host([]) })
  try {
    await w.request('factory.config', { factoryCommand: fake, setupCommand: '' })
    const s = await w.request('factory.setup')
    const by = Object.fromEntries(s.items.map((i) => [i.id, i]))
    assert.deepEqual(Object.keys(by).sort(), ['deliveryLens', 'factory', 'git', 'node', 'orchestration'])
    assert.equal(by.factory.state, 'ok')
    assert.equal(by.git.state, 'ok')
    assert.equal(by.orchestration.state, 'disabled')
    assert.equal(by.deliveryLens.required, false)
    assert.equal(s.ready, false)
    assert.equal(s.defaultCommand, false)
    await w.request('factory.config', { factoryCommand: join(bin, 'nao-existe') })
    assert.equal((await w.request('factory.setup')).items.find((i) => i.id === 'factory')?.state, 'missing')
  } finally {
    if (prev === undefined) delete process.env.ORCA_CLI
    else process.env.ORCA_CLI = prev
    await w.deactivate()
  }
})

test('terminal que não abre: erro terminalFailed com o motivo (o painel traduz)', async () => {
  const repo = makeRepo('factory-sandbox', sandboxJob())
  const w = await mountWorker(main, {
    host: host([repo], {
      'terminal.create': () => {
        throw new Error('no pty')
      }
    })
  })
  await assert.rejects(w.request('factory.launch', { kind: 'init', repo }), /terminalFailed.*no pty/)
  await w.deactivate()
})
