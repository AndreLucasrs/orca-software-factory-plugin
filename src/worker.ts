// Worker do plugin (processo Node no host do Orca). Lê factory/jobs/*/job.json dos projetos abertos,
// abre artefatos e o relatório, e manda `factory run|resume` para um terminal do Orca no repo.
// O painel não toca no disco nem no host: pergunta tudo por plugin.request.
import { execFile } from 'node:child_process'
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { randomUUID } from 'node:crypto'
import { homedir, hostname, tmpdir } from 'node:os'
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from 'node:path'
import type { OrcaWorkerApi } from 'orca/worker'
import { CommandError, displayLine, INLINE_CARD_LIMIT, infoNeedsFile, shellQuote, terminalLine, type FactoryInput } from './lib/command'
import { workerError } from './lib/errors'
import { detail, isSafeJobId, sortJobs, summarize, type ProcessProbe } from './lib/jobs'
import {
  checkDeliveryLens,
  checkFactory,
  checkGit,
  checkNode,
  checkOrchestration,
  installLine,
  isReady,
  isTool,
  setupScripts,
  type RunResult
} from './lib/setup'
import type { CommandInput, Config, FactoryType, JobSummary, Overview, RepoInfo, SetupStatus, WorkerError, WorkerErrorKey } from './protocol'

type Project = { path: string; name: string; workspaceId: string | null }

const DEFAULTS: Config = { factoryCommand: 'factory', setupCommand: '', language: 'auto' }
const LANGUAGES = ['auto', 'pt', 'en', 'es', 'de', 'fr', 'zh', 'ja']

/** O processo dono de um job running ainda existe? (kill 0 só pergunta; EPERM = existe, de outro usuário) */
export const localProbe: ProcessProbe = {
  host: hostname(),
  isAlive: (pid) => {
    try {
      process.kill(pid, 0)
      return true
    } catch (e) {
      return (e as { code?: string }).code === 'EPERM'
    }
  }
}

/** Texto longo do painel (card, info) num arquivo temporário só do usuário. */
function tempText(kind: 'card' | 'info', text: string): string {
  const dir = join(tmpdir(), 'orca-software-factory-cards')
  mkdirSync(dir, { recursive: true, mode: 0o700 })
  const file = join(dir, `${kind}-${Date.now()}-${randomUUID().slice(0, 8)}.md`)
  writeFileSync(file, text, { mode: 0o600 })
  return file
}
const PROJECTS_TTL_MS = 15_000
const LIST_TIMEOUT_MS = 20_000

/** Falha com uma chave que o painel traduz (src/lib/errors.ts); `code` é o código de erro do host. */
function fail(code: string, key: WorkerErrorKey, params?: Record<string, string>): never {
  throw workerError(code, key, params)
}

const inside = (root: string, p: string) => {
  const r = relative(root, p)
  return r !== '' && !r.startsWith('..') && !isAbsolute(r)
}

function readJson(file: string): unknown {
  try {
    return JSON.parse(readFileSync(file, 'utf8'))
  } catch {
    return null
  }
}

/** Arquivos (relativos) da pasta do job, sem pastas ocultas (.tasks) e sem descer mais de 2 níveis. */
export function listFiles(dir: string, depth = 2, prefix = ''): string[] {
  let entries
  try {
    entries = readdirSync(join(dir, prefix), { withFileTypes: true })
  } catch {
    return []
  }
  const out: string[] = []
  for (const e of entries) {
    if (e.name.startsWith('.')) continue
    const rel = prefix ? `${prefix}/${e.name}` : e.name
    if (e.isDirectory()) {
      if (depth > 0) out.push(...listFiles(dir, depth - 1, rel))
    } else out.push(rel)
  }
  return out
}

/** Lê os jobs de um repo: só pastas com job.json válido. */
export function readRepoJobs(repo: string, repoName: string, probe: ProcessProbe = localProbe): { jobs: JobSummary[]; sig: string[] } {
  const dir = join(repo, 'factory', 'jobs')
  const jobs: JobSummary[] = []
  const sig: string[] = []
  let names: string[] = []
  try {
    names = readdirSync(dir)
  } catch {
    return { jobs, sig }
  }
  for (const name of names) {
    if (name.startsWith('.') || !isSafeJobId(name)) continue
    const file = join(dir, name, 'job.json')
    let st
    try {
      st = statSync(file)
    } catch {
      continue
    }
    const s = summarize(readJson(file), { repo, repoName, dirName: name, mtimeMs: st.mtimeMs, probe })
    // alive entra na assinatura: o processo morrer não muda o job.json, mas muda o que o painel mostra
    sig.push(`${file}:${st.mtimeMs}:${st.size}:${s?.alive ?? ''}`)
    if (s) jobs.push(s)
  }
  return { jobs, sig }
}

/** timedOut: o processo foi morto ao passar de timeoutMs. */
function run(cmd: string, args: string[], timeoutMs: number): Promise<RunResult & { timedOut: boolean }> {
  return new Promise((done) => {
    execFile(cmd, args, { timeout: timeoutMs, maxBuffer: 8 * 1024 * 1024, env: process.env }, (err, stdout, stderr) => {
      const code = err ? (typeof (err as { code?: unknown }).code === 'number' ? ((err as { code: number }).code) : null) : 0
      const timedOut = !!err && (err as { killed?: boolean }).killed === true && code === null
      done({ ok: !err, code, timedOut, stdout: String(stdout), stderr: String(stderr || (err ? err.message : '')) })
    })
  })
}

/** Por que `factory list --json` não serviu: sem resposta no prazo, saiu com erro, ou a saída não tem tipos. */
export function listError(r: RunResult & { timedOut: boolean }, timeoutMs: number): WorkerError {
  const last = (r.stderr || r.stdout).trim().split('\n').pop()?.slice(0, 160) || '?'
  if (r.timedOut) return { key: 'listTimeout', params: { seconds: String(Math.round(timeoutMs / 1000)) } }
  if (!r.ok) return { key: 'listFailed', params: { code: r.code === null ? '?' : String(r.code), detail: last } }
  return { key: 'listBadOutput', params: { detail: r.stdout.trim().slice(0, 160) || '?' } }
}

/** Roda um script no shell de login da pessoa (o mesmo PATH de um terminal do Orca). */
const shellRun = (script: string, timeoutMs = 20_000) => run(process.env.SHELL || '/bin/zsh', ['-lc', script], timeoutMs)

const ORCA_BIN_FALLBACK = '/Applications/Orca.app/Contents/Resources/bin/orca'
function orcaCli(args: string[], timeoutMs = 20_000) {
  const bin = process.env.ORCA_CLI ?? (existsSync(ORCA_BIN_FALLBACK) ? ORCA_BIN_FALLBACK : 'orca')
  return run(bin, args, timeoutMs)
}

export default function activate(orca: OrcaWorkerApi): void {
  let projectsCache: { at: number; list: Project[] } | null = null

  async function config(): Promise<Config> {
    let s: Record<string, unknown> = {}
    try {
      s = (await orca.settings.get()) as Record<string, unknown>
    } catch {}
    return {
      factoryCommand: typeof s.factoryCommand === 'string' && s.factoryCommand.trim() ? s.factoryCommand : DEFAULTS.factoryCommand,
      setupCommand: typeof s.setupCommand === 'string' ? s.setupCommand : DEFAULTS.setupCommand,
      language: typeof s.language === 'string' && LANGUAGES.includes(s.language) ? s.language : DEFAULTS.language
    }
  }

  async function projects(force = false): Promise<Project[]> {
    if (!force && projectsCache && Date.now() - projectsCache.at < PROJECTS_TTL_MS) return projectsCache.list
    const [p, w] = await Promise.all([
      orca.host.call('project.list'),
      orca.host.call('workspace.list').catch(() => ({ workspaces: [] as { id: string; path: string; kind: string }[] }))
    ])
    const wsByPath = new Map<string, string>()
    for (const ws of w.workspaces) if (ws.kind === 'worktree' || ws.kind === 'folder') wsByPath.set(resolve(ws.path), ws.id)
    const list = p.projects
      .filter((x) => x.kind === 'git' && !x.hidden && (x.hostId === null || x.hostId === 'local'))
      .map((x) => ({ path: resolve(x.path), name: x.name, workspaceId: wsByPath.get(resolve(x.path)) ?? null }))
    projectsCache = { at: Date.now(), list }
    return list
  }

  /** Só repos que o Orca conhece; o painel nunca escolhe um caminho qualquer. */
  async function project(repo: string): Promise<Project> {
    const want = resolve(repo)
    let p = (await projects()).find((x) => x.path === want)
    if (!p) p = (await projects(true)).find((x) => x.path === want)
    if (!p) fail('invalid_params', 'repoNotOpen', { repo })
    return p
  }

  function jobDir(p: Project, id: string): string {
    if (!isSafeJobId(id)) fail('invalid_params', 'badJobId', { id })
    const dir = join(p.path, 'factory', 'jobs', id)
    if (!existsSync(join(dir, 'job.json'))) fail('invalid_params', 'jobNotFound', { id })
    return dir
  }

  async function openFile(p: Project, abs: string): Promise<{ ok: boolean; via: string; error?: string }> {
    if (p.workspaceId && orca.host.has('editor.open')) {
      try {
        await orca.host.call('editor.open', { workspaceId: p.workspaceId, path: relative(p.path, abs) })
        if (orca.host.has('workspace.open')) await orca.host.call('workspace.open', { workspaceId: p.workspaceId }).catch(() => {})
        return { ok: true, via: 'editor.open' }
      } catch (e) {
        orca.log(`editor.open failed (${(e as Error).message}); trying orca file open`)
      }
    }
    const r = await orcaCli(['file', 'open', abs, '--worktree', `path:${p.path}`, '--focus', '--json'])
    return r.ok ? { ok: true, via: 'orca file open' } : { ok: false, via: 'orca file open', error: r.stderr.trim().slice(0, 500) }
  }

  async function line(input: CommandInput): Promise<{ line: string; display: string; cfg: Config; p: Project | null }> {
    if (!input || !['run', 'resume', 'init', 'install'].includes(input.kind)) fail('invalid_params', 'badKind', { kind: String((input as { kind?: unknown } | null)?.kind ?? '') })
    const cfg = await config()
    if (input.kind === 'install') {
      if (!isTool(input.tool)) fail('invalid_params', 'badTool', { tool: String(input.tool) })
      const l = installLine(input.tool, cfg)
      return { line: l, display: displayLine(l, homedir()), cfg, p: null }
    }
    const p = await project(input.repo)
    const norm = { ...input, repo: p.path } as FactoryInput
    if (norm.kind === 'resume') {
      const dir = jobDir(p, norm.job)
      if (norm.answer) {
        const d = detail(readJson(join(dir, 'job.json')), { repo: p.path, repoName: p.name, dirName: norm.job, mtimeMs: 0, files: [] })
        const options = d?.decision?.options ?? []
        if (!options.includes(norm.answer)) fail('invalid_params', 'badAnswer', { answer: norm.answer, options: options.join(', ') || '-' })
      }
    }
    let cardFile: string | undefined
    let infoFile: string | undefined
    if (norm.kind === 'run' && norm.card.length > INLINE_CARD_LIMIT) cardFile = tempText('card', norm.card)
    if (norm.kind === 'resume' && infoNeedsFile(norm.info)) infoFile = tempText('info', norm.info!.trim())
    let l: string
    try {
      l = terminalLine(norm, cfg, { cardFile, infoFile })
    } catch (e) {
      if (e instanceof CommandError) fail('invalid_params', e.key, e.params)
      throw e
    }
    return { line: l, display: displayLine(l, homedir()), cfg, p }
  }

  // Idioma (ou outro ajuste) trocado em Settings: os painéis abertos redesenham na hora.
  try {
    orca.settings.onDidChange(() => {
      void config().then((c) => orca.panels.post('factory.config', c)).catch(() => {})
    })
  } catch {}

  // Setup check: tudo em paralelo; uma checagem por vez (o painel pede ao abrir e em "Verificar de novo").
  let setupInFlight: Promise<SetupStatus> | null = null
  async function setupCheck(): Promise<SetupStatus> {
    const cfg = await config()
    const s = setupScripts(cfg)
    const [factory, node, lens, git, orch] = await Promise.all([
      shellRun(s.factory),
      shellRun(s.node),
      shellRun(s.deliveryLens),
      shellRun(s.git),
      orcaCli(['orchestration', 'run-list', '--json'], 15_000)
    ])
    const items = [checkFactory(factory), checkNode(node), checkOrchestration(orch), checkGit(git), checkDeliveryLens(lens)]
    return { items, ready: isReady(items), defaultCommand: cfg.factoryCommand.trim() === 'factory', checkedAt: Date.now() }
  }
  orca.panels.handle('factory.setup', async () => {
    if (!setupInFlight) setupInFlight = setupCheck().finally(() => (setupInFlight = null))
    return setupInFlight
  })

  orca.panels.handle('factory.overview', async () => {
    const errors: WorkerError[] = []
    let list: Project[] = []
    try {
      list = await projects()
    } catch (e) {
      errors.push({ key: 'projectsFailed', params: { detail: (e as Error).message } })
    }
    const repos: RepoInfo[] = []
    let jobs: JobSummary[] = []
    const sig: string[] = []
    const all: Overview['projects'] = []
    for (const p of list) {
      const initialized = existsSync(join(p.path, 'factory', 'checks.sh'))
      all.push({ path: p.path, name: p.name, initialized })
      const r = readRepoJobs(p.path, p.name)
      if (!initialized && !r.jobs.length) continue
      repos.push({ path: p.path, name: p.name, workspaceId: p.workspaceId, initialized, jobCount: r.jobs.length })
      jobs = jobs.concat(r.jobs)
      sig.push(...r.sig)
    }
    // Projetos com factory init entram na assinatura: o painel sai do "como começar" sozinho.
    sig.push(...all.filter((x) => x.initialized).map((x) => `init:${x.path}`))
    const overview: Overview = { repos, projects: all, jobs: sortJobs(jobs), signature: sig.sort().join('|'), errors }
    return overview
  })

  orca.panels.handle('factory.job', async ({ repo, id }) => {
    const p = await project(repo)
    const dir = jobDir(p, id)
    const st = statSync(join(dir, 'job.json'))
    return detail(readJson(join(dir, 'job.json')), { repo: p.path, repoName: p.name, dirName: id, mtimeMs: st.mtimeMs, files: listFiles(dir), probe: localProbe })
  })

  orca.panels.handle('factory.types', async ({ repo }) => {
    const p = await project(repo)
    const cfg = await config()
    // 1) a própria fábrica: `factory list --repo <r> --json` → { factories: [{ type, file }] }
    const shell = process.env.SHELL || '/bin/zsh'
    const cmd = terminalLineFor(cfg, ['list', '--repo', p.path, '--json'])
    const r = await run(shell, ['-lc', cmd], LIST_TIMEOUT_MS)
    if (r.ok) {
      try {
        const parsed = JSON.parse(r.stdout) as { factories?: { type?: unknown; file?: unknown }[] }
        const types = (parsed.factories ?? [])
          .filter((f) => typeof f.type === 'string')
          .map((f) => ({ type: String(f.type), file: String(f.file ?? '') }))
        if (types.length) return { types, source: 'cli' as const }
      } catch {}
    }
    // 2) sem o CLI: lê os JSON das fábricas (embutidas, pela pasta registrada nos jobs, e do repo)
    const found = new Map<string, FactoryType>()
    const addDir = (d: string) => {
      try {
        for (const f of readdirSync(d)) if (f.endsWith('.json')) found.set(basename(f, '.json'), { type: basename(f, '.json'), file: join(d, f) })
      } catch {}
    }
    for (const q of await projects()) {
      for (const name of safeReaddir(join(q.path, 'factory', 'jobs'))) {
        const j = readJson(join(q.path, 'factory', 'jobs', name, 'job.json')) as { factory?: { file?: unknown } } | null
        const file = j?.factory?.file
        if (typeof file === 'string' && isAbsolute(file) && !inside(join(q.path, 'factory'), file)) addDir(dirname(file))
      }
    }
    addDir(join(p.path, 'factory', 'factories')) // as do repo têm precedência
    return {
      types: [...found.values()].sort((a, b) => a.type.localeCompare(b.type)),
      source: 'files' as const,
      cliError: listError(r, LIST_TIMEOUT_MS)
    }
  })

  orca.panels.handle('factory.openArtifact', async ({ repo, id, path }) => {
    const p = await project(repo)
    const dir = jobDir(p, id)
    const abs = resolve(dir, path)
    if (!inside(dir, abs) || !existsSync(abs)) fail('invalid_params', 'artifactNotFound', { path })
    return openFile(p, abs)
  })

  orca.panels.handle('factory.openReport', async ({ repo, id }) => {
    const p = await project(repo)
    const dir = jobDir(p, id)
    const abs = join(dir, 'report.html')
    if (!existsSync(abs)) fail('invalid_params', 'reportNotFound', { id })
    // A API de plugins não abre o navegador embutido; o CLI do Orca abre (orca browser tab create).
    const url = `file://${abs.split(sep).map(encodeURIComponent).join('/')}`
    const r = await orcaCli(['browser', 'tab', 'create', '--url', url, '--worktree', `path:${p.path}`, '--focus', '--json'])
    if (r.ok) return { ok: true, via: 'orca browser tab create' }
    const browserError = r.stderr.trim().slice(0, 300) || '?'
    orca.log(`orca browser tab create failed: ${browserError}`)
    const f = await openFile(p, abs)
    return f.ok ? { ...f, browserError } : f
  })

  orca.panels.handle('factory.preview', async (input) => {
    const l = await line(input)
    return { line: l.line, display: l.display }
  })

  orca.panels.handle('factory.launch', async (input) => {
    const l = await line(input)
    const title =
      input.kind === 'run'
        ? `factory run ${input.type}`
        : input.kind === 'resume'
          ? `factory resume ${input.job}`
          : input.kind === 'init'
            ? `factory init ${l.p?.name ?? ''}`
            : `npm install -g ${input.tool}`
    // `factory run/resume` precisa rodar num terminal do Orca: a Run fica com o ORCA_TERMINAL_HANDLE dele.
    // O install não tem repo: vai no workspace de qualquer projeto aberto (ou no ativo).
    const workspaceId = l.p ? l.p.workspaceId : ((await projects().catch(() => [])).find((x) => x.workspaceId)?.workspaceId ?? null)
    if (workspaceId && orca.host.has('terminal.create')) {
      let terminalId: string
      try {
        ;({ terminalId } = await orca.host.call('terminal.create', { workspaceId, title, command: l.line }))
      } catch (e) {
        fail('action_failed', 'terminalFailed', { detail: (e as Error).message.slice(0, 300) || '?' })
      }
      if (orca.host.has('terminal.focus')) await orca.host.call('terminal.focus', { terminalId }).catch(() => {})
      return { line: l.line, display: l.display, terminalId, via: 'terminal.create' }
    }
    const worktree = l.p ? `path:${l.p.path}` : 'active'
    const r = await orcaCli(['terminal', 'create', '--worktree', worktree, '--title', title, '--command', l.line, '--focus', '--json'])
    if (!r.ok) fail('action_failed', 'terminalFailed', { detail: r.stderr.trim().slice(0, 300) || '?' })
    let terminalId: string | null = null
    try {
      terminalId = (JSON.parse(r.stdout) as { result?: { terminal?: { handle?: string } } }).result?.terminal?.handle ?? null
    } catch {}
    return { line: l.line, display: l.display, terminalId, via: 'orca terminal create' }
  })

  orca.panels.handle('factory.show', async (input) => {
    const payload: { repo?: string; id?: string; view?: 'list' | 'new'; setup?: boolean } = {}
    if (input?.repo && input?.id) {
      const p = await project(input.repo)
      jobDir(p, input.id)
      payload.repo = p.path
      payload.id = input.id
    } else if (input?.view === 'new') payload.view = 'new'
    else payload.view = 'list'
    if (input?.setup === true) payload.setup = true
    orca.panels.post('factory.show', payload)
    return { posted: true }
  })

  orca.panels.handle('factory.config', async (input) => {
    if (input && typeof input === 'object') {
      for (const k of ['factoryCommand', 'setupCommand'] as const) {
        if (typeof input[k] === 'string') await orca.settings.set(k, input[k] as string)
      }
      if (typeof input.language === 'string') {
        if (!LANGUAGES.includes(input.language)) fail('invalid_params', 'badLanguage', { language: input.language, languages: LANGUAGES.join(', ') })
        await orca.settings.set('language', input.language)
      }
    }
    return config()
  })
}

function safeReaddir(d: string): string[] {
  try {
    return readdirSync(d)
  } catch {
    return []
  }
}

/** `[setup &&] <factory> <args>` para rodar escondido (só leitura: `factory list`). */
function terminalLineFor(cfg: Config, args: string[]): string {
  const exe = cfg.factoryCommand.trim() || 'factory'
  const setup = cfg.setupCommand.trim()
  return `${setup ? `${setup} && ` : ''}${exe} ${args.map(shellQuote).join(' ')}`
}
