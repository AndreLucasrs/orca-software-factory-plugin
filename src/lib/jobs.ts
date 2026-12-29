// Lê o job.json da fábrica e transforma no que o painel mostra. Puro: recebe o JSON já lido e a
// lista de arquivos da pasta do job; quem toca no disco é src/worker.ts.
import type { Decision, JobDetail, JobSummary, StageRow, Tone } from '../protocol'

export const JOB_STATUS: Record<string, { label: string; tone: Tone }> = {
  running: { label: 'Rodando', tone: 'accent' },
  needs_info: { label: 'Precisa de informação', tone: 'warning' },
  rejected: { label: 'Rejeitado', tone: 'danger' },
  not_reproduced: { label: 'Não reproduzido', tone: 'warning' },
  escalated: { label: 'Decisão pendente', tone: 'warning' },
  approved: { label: 'Aprovado', tone: 'success' },
  failed: { label: 'Falhou', tone: 'danger' }
}

export const STAGE_STATUS: Record<string, { label: string; tone: Tone }> = {
  running: { label: 'rodando', tone: 'accent' },
  passed: { label: 'passou', tone: 'success' },
  failed: { label: 'falhou', tone: 'danger' },
  violation: { label: 'violação', tone: 'danger' },
  skipped: { label: 'pulada', tone: 'neutral' },
  stopped: { label: 'parou', tone: 'warning' }
}

const str = (v: unknown): string | null => (typeof v === 'string' && v.trim() ? v : null)
const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null)
const time = (v: unknown): number | null => {
  const s = str(v)
  if (!s) return null
  const t = Date.parse(s)
  return Number.isNaN(t) ? null : t
}

export function formatDuration(ms: number | null): string {
  if (ms === null || ms < 0) return '-'
  const s = Math.round(ms / 1000)
  if (s < 60) return `${s}s`
  const m = Math.floor(s / 60)
  if (m < 60) return `${m}m ${String(s % 60).padStart(2, '0')}s`
  return `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, '0')}m`
}

/** Um id de job vira nome de pasta: nada de barra, nada de "..". */
export function isSafeJobId(id: string): boolean {
  return /^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(id) && !id.includes('..')
}

/** Como saber se um pid está vivo nesta máquina (o worker passa o de verdade; testes passam um falso). */
export type ProcessProbe = { host: string; isAlive: (pid: number) => boolean }

/** O motor reescreve job.process.heartbeatAt a cada ~30 s; sem batida há mais que isto, o processo parou. */
export const HEARTBEAT_STALE_MS = 120_000

/**
 * O job running ainda tem dono?
 * - `alive` já calculado (`factory list --json`) vale como está.
 * - job.process.heartbeatAt com mais de 120 s: parou, em qualquer máquina (o pid de outra máquina
 *   não dá para checar, a batida dá).
 * - pid desta máquina: kill -0 decide.
 * - sem heartbeat (CLI antigo) e pid de outra máquina, ou sem pid: não dá para saber, conta como vivo.
 * Só faz sentido para status running.
 */
export function aliveOf(j: Record<string, unknown>, probe?: ProcessProbe, now: number = Date.now()): boolean | null {
  if (j.status !== 'running') return null
  if (typeof j.alive === 'boolean') return j.alive
  const p = (j.process && typeof j.process === 'object' ? j.process : null) as Record<string, unknown> | null
  const beat = time(p?.heartbeatAt)
  if (beat !== null && now - beat > HEARTBEAT_STALE_MS) return false
  if (!probe) return beat !== null ? true : null
  const pid = num(p?.pid)
  if (!pid || p?.host !== probe.host) return true
  return probe.isAlive(pid)
}

export function summarize(
  raw: unknown,
  ctx: { repo: string; repoName: string; dirName: string; mtimeMs: number; probe?: ProcessProbe; now?: number }
): JobSummary | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null
  const j = raw as Record<string, unknown>
  const status = str(j.status) ?? 'unknown'
  const known = JOB_STATUS[status] ?? { label: status, tone: 'neutral' as Tone }
  return {
    repo: ctx.repo,
    repoName: ctx.repoName,
    id: str(j.id) ?? ctx.dirName,
    type: str(j.type) ?? '?',
    title: str(j.title) ?? str(j.id) ?? ctx.dirName,
    status,
    statusLabel: known.label,
    tone: known.tone,
    rounds: num(j.rounds) ?? 0,
    updatedAt: time(j.updatedAt) ?? time(j.endedAt) ?? Math.round(ctx.mtimeMs),
    waiting: decisionOf(j) !== null || status === 'needs_info' || status === 'not_reproduced',
    alive: aliveOf(j, ctx.probe, ctx.now)
  }
}

/** Decisão pendente quando escalated: job.pending (o que `factory resume --answer` aceita) e, num
 *  job.json antigo sem pending, as opções dos gates do Orca (orca.gates). */
export function decisionOf(j: Record<string, unknown>): Decision | null {
  if (j.status !== 'escalated') return null
  const orca = (j.orca && typeof j.orca === 'object' ? j.orca : {}) as Record<string, unknown>
  const gates = (Array.isArray(orca.gates) ? (orca.gates as Record<string, unknown>[]) : []).filter(
    (g) => g && Array.isArray(g.options) && g.options.length
  )
  const gateIds = gates.map((g) => String(g.id ?? '')).filter(Boolean)
  const p = (j.pending && typeof j.pending === 'object' ? j.pending : null) as Record<string, unknown> | null
  if (p && Array.isArray(p.options) && p.options.length) {
    return { question: str(p.question) ?? str(j.reason) ?? '', options: p.options.map(String), gateIds }
  }
  if (gates.length) {
    const options = [...new Set(gates.flatMap((g) => (g.options as unknown[]).map(String)))]
    return { question: str(gates[0].question) ?? str(j.reason) ?? '', options, gateIds }
  }
  return null
}

const ORDER = ['intake.md', 'triage.md', 'repro.md', 'root-cause.md', 'spec.md']
const TAIL = ['decision.md', 'narrative.md']

/** .md e .txt da pasta do job, na ordem do fluxo: entrada, rodadas, decisão, narrativa, resto. */
export function sortArtifacts(files: string[]): string[] {
  const wanted = files.filter((f) => /\.(md|txt)$/i.test(f) && !f.split('/').some((p) => p.startsWith('.')))
  const rank = (f: string): [number, number, string] => {
    const i = ORDER.indexOf(f)
    if (i >= 0) return [0, i, f]
    const m = /^round-(\d+)\//.exec(f)
    if (m) {
      const inner = f.slice(m[0].length)
      const step = inner.startsWith('build') ? 0 : inner.startsWith('gate') ? 1 : 2
      return [1, Number(m[1]) * 10 + step, f]
    }
    const t = TAIL.indexOf(f)
    if (t >= 0) return [2, t, f]
    return [3, 0, f]
  }
  return wanted.sort((a, b) => {
    const [x1, y1, z1] = rank(a)
    const [x2, y2, z2] = rank(b)
    return x1 - x2 || y1 - y2 || z1.localeCompare(z2)
  })
}

export function detail(
  raw: unknown,
  ctx: { repo: string; repoName: string; dirName: string; mtimeMs: number; files: string[]; now?: number; probe?: ProcessProbe }
): JobDetail | null {
  const sum = summarize(raw, ctx)
  if (!sum) return null
  const j = raw as Record<string, unknown>
  const files = new Set(ctx.files)
  const stagesRaw = Array.isArray(j.stages) ? (j.stages as Record<string, unknown>[]) : []
  const stages: StageRow[] = stagesRaw.map((s, i) => {
    const status = str(s.status) ?? '?'
    const st = STAGE_STATUS[status] ?? { label: status, tone: 'neutral' as Tone }
    const started = time(s.startedAt)
    const ended = time(s.endedAt) ?? (status === 'running' && started !== null ? (ctx.now ?? Date.now()) : null)
    const durationMs = started !== null && ended !== null ? ended - started : null
    const artifact = str(s.artifact)
    const round = num(s.round)
    return {
      key: `${i}-${str(s.id) ?? 'etapa'}`,
      id: str(s.id) ?? '?',
      round,
      role: str(s.role) ?? '-',
      agent: str(s.agent),
      verdict: str(s.verdict),
      status,
      statusLabel: st.label,
      tone: st.tone,
      durationMs,
      duration: formatDuration(durationMs),
      artifact: artifact && files.has(artifact) ? artifact : null
    }
  })
  const pr = j.pr && typeof j.pr === 'object' ? (j.pr as Record<string, unknown>) : null
  const orca = (j.orca && typeof j.orca === 'object' ? j.orca : {}) as Record<string, unknown>
  const report = str(j.report) && files.has(String(j.report)) ? String(j.report) : files.has('report.html') ? 'report.html' : null
  return {
    ...sum,
    reason: str(j.reason),
    base: str(j.base),
    head: str(j.head),
    runId: str(orca.runId),
    stages,
    artifacts: sortArtifacts(ctx.files),
    report,
    decision: decisionOf(j),
    needsInfo: sum.status === 'needs_info' || sum.status === 'not_reproduced',
    canRetry: sum.status === 'failed',
    pr: pr
      ? {
          status: String(pr.status ?? '?'),
          ...(str(pr.url) ? { url: String(pr.url) } : {}),
          ...(str(pr.hint) ? { hint: String(pr.hint) } : {})
        }
      : null,
    card: str(j.card)
  }
}

/** Mais novo primeiro; empate pelo id, para a ordem não pular entre consultas. */
export function sortJobs<T extends { updatedAt: number; id: string }>(jobs: T[]): T[] {
  return [...jobs].sort((a, b) => b.updatedAt - a.updatedAt || a.id.localeCompare(b.id))
}
