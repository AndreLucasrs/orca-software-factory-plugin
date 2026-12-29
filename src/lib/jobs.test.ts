// Leitura do job.json: o exemplo é o job real do sandbox, com os caminhos trocados.
import { assert, test } from 'orca/testing'
import { aliveOf, decisionOf, detail, formatDuration, isSafeJobId, sortArtifacts, sortJobs, summarize } from './jobs'
import { SANDBOX_FILES, sandboxJob } from '../../test/fixtures'

const ctx = { repo: '/repos/factory-sandbox', repoName: 'factory-sandbox', dirName: 'adicionar-capitalize-em-src-strings-js', mtimeMs: 1 }

test('resumo do job aprovado do sandbox', () => {
  const s = summarize(sandboxJob(), ctx)!
  assert.equal(s.id, 'adicionar-capitalize-em-src-strings-js')
  assert.equal(s.type, 'feature')
  assert.equal(s.statusLabel, 'Aprovado')
  assert.equal(s.tone, 'success')
  assert.equal(s.rounds, 1)
  assert.equal(s.updatedAt, Date.parse('2026-12-29T14:04:03.541Z'))
  assert.equal(s.waiting, false)
})

test('job.json inválido ou sem campos', () => {
  assert.equal(summarize(null, ctx), null)
  assert.equal(summarize([1], ctx), null)
  const s = summarize({ status: 'algo-novo' }, { ...ctx, mtimeMs: 42 })!
  assert.equal(s.id, ctx.dirName)
  assert.equal(s.statusLabel, 'algo-novo')
  assert.equal(s.tone, 'neutral')
  assert.equal(s.updatedAt, 42)
})

test('detalhe: linha do tempo, durações, artefatos e relatório', () => {
  const d = detail(sandboxJob(), { ...ctx, files: SANDBOX_FILES })!
  assert.equal(d.stages.length, 7)
  const [intake, , build, gate] = d.stages
  assert.deepEqual([intake.id, intake.agent, intake.verdict, intake.statusLabel, intake.duration], ['intake', 'claude', 'ACCEPT', 'passou', '20s'])
  assert.equal(build.round, 1)
  assert.equal(build.artifact, 'round-1/build.md')
  assert.equal(gate.duration, '-')
  assert.equal(gate.artifact, 'round-1/gate.txt')
  assert.equal(d.stages[6].duration, '2m 46s')
  assert.equal(d.report, 'report.html')
  assert.deepEqual(d.artifacts, [
    'intake.md', 'spec.md', 'round-1/build.md', 'round-1/gate.txt', 'round-1/review-reviewer-code.md', 'decision.md', 'narrative.md'
  ])
  assert.equal(d.decision, null)
  assert.equal(d.needsInfo, false)
  assert.equal(d.canRetry, false)
  assert.equal(d.runId, 'run_df89f768235d')
  assert.equal(d.pr?.status, 'not_opened')
})

test('artefato que não existe no disco não vira link', () => {
  const d = detail(sandboxJob(), { ...ctx, files: ['intake.md'] })!
  assert.equal(d.stages[0].artifact, 'intake.md')
  assert.equal(d.stages[1].artifact, null)
  assert.equal(d.report, null)
})

test('escalated: job.pending tem precedência sobre orca.gates', () => {
  const j = {
    ...sandboxJob(),
    status: 'escalated',
    reason: 'rodadas esgotadas',
    pending: { kind: 'decision', question: 'Aprovar mesmo assim?', options: ['approve', 'reject', 'another-round'] },
    orca: { runId: 'run_x', gates: [{ id: 'gate_1', question: 'Pergunta do gate', options: ['approve', 'reject'] }] }
  }
  assert.deepEqual(decisionOf(j), { question: 'Aprovar mesmo assim?', options: ['approve', 'reject', 'another-round'], gateIds: ['gate_1'] })
  assert.equal(summarize(j, ctx)!.waiting, true)
  assert.equal(summarize(j, ctx)!.statusLabel, 'Decisão pendente')
})

test('escalated sem pending (job.json antigo): usa os gates; sem nada, nenhuma decisão', () => {
  const j = { status: 'escalated', orca: { gates: [{ id: 'g', question: 'Q?', options: ['approve', 'reject'] }] } }
  assert.deepEqual(decisionOf(j), { question: 'Q?', options: ['approve', 'reject'], gateIds: ['g'] })
  assert.equal(decisionOf({ status: 'escalated', orca: { gates: [] } }), null)
  assert.equal(decisionOf({ status: 'approved', pending: { options: ['x'] } }), null)
})

test('needs_info, not_reproduced e failed', () => {
  const n = detail({ ...sandboxJob(), status: 'needs_info', reason: 'Qual o formato?' }, { ...ctx, files: [] })!
  assert.equal(n.needsInfo, true)
  assert.equal(n.waiting, true)
  assert.equal(detail({ status: 'not_reproduced' }, { ...ctx, files: [] })!.needsInfo, true)
  const f = detail({ status: 'failed' }, { ...ctx, files: [] })!
  assert.equal(f.canRetry, true)
  assert.equal(f.tone, 'danger')
})

test('etapa rodando conta o tempo até agora', () => {
  const j = { status: 'running', stages: [{ id: 'build', role: 'builder', status: 'running', startedAt: '2026-12-29T10:00:00.000Z' }] }
  const d = detail(j, { ...ctx, files: [], now: Date.parse('2026-12-29T10:01:05.000Z') })!
  assert.equal(d.stages[0].duration, '1m 05s')
  assert.equal(d.stages[0].statusLabel, 'rodando')
})

test('ordem: mais novo primeiro; artefatos na ordem do fluxo', () => {
  const sorted = sortJobs([{ id: 'a', updatedAt: 1 }, { id: 'c', updatedAt: 3 }, { id: 'b', updatedAt: 3 }])
  assert.deepEqual(sorted.map((x) => x.id), ['b', 'c', 'a'])
  assert.deepEqual(
    sortArtifacts(['decision.md', 'round-2/build.md', 'round-1/review-x.md', 'triage.md', 'round-1/build.md', 'lens.json', '.tasks/01.md', 'root-cause.md', 'repro.md']),
    ['triage.md', 'repro.md', 'root-cause.md', 'round-1/build.md', 'round-1/review-x.md', 'round-2/build.md', 'decision.md']
  )
})

test('formatDuration e ids seguros', () => {
  assert.equal(formatDuration(null), '-')
  assert.equal(formatDuration(59_400), '59s')
  assert.equal(formatDuration(3_725_000), '1h 02m')
  assert.ok(isSafeJobId('adicionar-capitalize-em-src-strings-js'))
  assert.ok(!isSafeJobId('../etc'))
  assert.ok(!isSafeJobId('a/b'))
  assert.ok(!isSafeJobId('.tasks'))
})

test('processo parado: heartbeat vale em qualquer máquina; sem heartbeat, pid local', () => {
  const now = Date.parse('2026-12-29T12:00:00.000Z')
  const probe = { host: 'esta', isAlive: (pid: number) => pid === 1 }
  const ago = (s: number) => new Date(now - s * 1000).toISOString()
  const job = (process: Record<string, unknown>) => ({ status: 'running', process })
  // heartbeat recente em outra máquina: vivo
  assert.equal(aliveOf(job({ pid: 99, host: 'outra', heartbeatAt: ago(30) }), probe, now), true)
  // heartbeat velho (> 120 s) em outra máquina: parou
  assert.equal(aliveOf(job({ pid: 99, host: 'outra', heartbeatAt: ago(121) }), probe, now), false)
  // heartbeat velho nesta máquina, mesmo com o pid vivo: parou
  assert.equal(aliveOf(job({ pid: 1, host: 'esta', heartbeatAt: ago(600) }), probe, now), false)
  // pid local morto: parou (com ou sem heartbeat recente)
  assert.equal(aliveOf(job({ pid: 2, host: 'esta' }), probe, now), false)
  assert.equal(aliveOf(job({ pid: 2, host: 'esta', heartbeatAt: ago(10) }), probe, now), false)
  // sem heartbeat (CLI antigo), outra máquina: vivo
  assert.equal(aliveOf(job({ pid: 99, host: 'outra' }), probe, now), true)
  // heartbeat ilegível conta como ausente; status que não é running não se aplica
  assert.equal(aliveOf(job({ pid: 99, host: 'outra', heartbeatAt: 'ontem' }), probe, now), true)
  assert.equal(aliveOf({ status: 'approved', process: { heartbeatAt: ago(999) } }, probe, now), null)
  // summarize leva o now do contexto
  assert.equal(summarize(job({ pid: 99, host: 'outra', heartbeatAt: ago(200) }), { ...ctx, probe, now })!.alive, false)
})
