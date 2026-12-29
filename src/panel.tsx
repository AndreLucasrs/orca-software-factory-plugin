// Painel da software factory. Sem build: o Orca tira os tipos e compila o JSX ao carregar.
// Tudo que toca disco, terminal ou editor passa pelo worker (src/worker.ts) via plugin.request.
import {
  atom,
  Badge,
  Box,
  Button,
  Callout,
  Code,
  EmptyState,
  env,
  Heading,
  IconButton,
  KeyValue,
  List,
  ListItem,
  plugin,
  read,
  Row,
  Select,
  set,
  Skeleton,
  Stack,
  Table,
  Text,
  Textarea,
  type PanelContext
} from 'orca'
import { LANG_NAMES, LANGS, pickLang, strings, type T } from './lib/i18n'
import type { CommandInput, FactoryType, JobDetail, JobSummary, Overview, Tone } from './protocol'

type View = { kind: 'list' } | { kind: 'job'; repo: string; id: string } | { kind: 'new' }
type Notice = { tone: 'success' | 'danger' | 'warning' | 'neutral'; text: string; code?: string } | null

const POLL_MS = 4000
/** Depois de mandar run/resume, as ações daquele job ficam travadas até o job.json mudar ou isto passar. */
export const LOCK_MS = 30_000
const CLOCK_MS = 30_000

const overview = atom<Overview | null>(null)
const loadError = atom<string | null>(null)
const view = atom<View>({ kind: 'list' })
const job = atom<JobDetail | null>(null)
const notice = atom<Notice>(null)
/** Resposta escolhida na decisão, esperando confirmação, e o comando que iria para o terminal. */
const confirm = atom<{ input: CommandInput; display: string; label: string } | null>(null)
const infoText = atom('')
const busy = atom(false)
// Novo job
const newRepo = atom('')
const newType = atom('')
const newCard = atom('')
/** Idioma dos artefatos escolhido no novo job; null = o idioma da interface. "auto" = sem --lang. */
const newLang = atom<string | null>(null)
const types = atom<{ list: FactoryType[]; cliError?: string } | null>(null)
/** Configuração `language` do plugin: "auto" segue o idioma do Orca. */
const langSetting = atom('auto')
/** Relógio para os "há 2 min." andarem sem nova leitura do disco. */
const now = atom(Date.now())
/** run/resume recém-enviados: key = repo + job (ou "run" + repo), com o que havia antes. */
type Lock = { key: string; updatedAt: number | null; jobCount: number | null; until: number }
const locks = atom<Lock[]>([])

/** As strings no idioma atual (lê langSetting: quem chama redesenha quando ele muda). */
function useT(): T {
  return strings(pickLang(read(langSetting), env.locale))
}

const lockKey = (input: CommandInput) => (input.kind === 'run' ? `run\0${input.repo}` : `${input.repo}\0${input.job}`)

function isLocked(key: string): boolean {
  read(now)
  return read(locks).some((l) => l.key === key && l.until > Date.now())
}

/** Solta as travas vencidas e as dos jobs que já mudaram (updatedAt novo, ou job novo no repo). */
function pruneLocks(): void {
  const list = read(locks)
  if (!list.length) return
  const o = read(overview)
  const j = read(job)
  const t = Date.now()
  const keep = list.filter((l) => {
    if (l.until <= t) return false
    if (l.key.startsWith('run\0')) {
      const repo = o?.repos.find((r) => `run\0${r.path}` === l.key)
      return !(repo && l.jobCount !== null && repo.jobCount > l.jobCount)
    }
    const s = o?.jobs.find((x) => `${x.repo}\0${x.id}` === l.key)
    const cur = j && `${j.repo}\0${j.id}` === l.key ? j.updatedAt : s?.updatedAt
    return cur === undefined || cur === l.updatedAt
  })
  if (keep.length !== list.length) set(locks, keep)
}

function lockAfterLaunch(input: CommandInput): void {
  const o = read(overview)
  const j = read(job)
  let updatedAt: number | null = null
  let jobCount: number | null = null
  if (input.kind === 'resume') {
    updatedAt = j && j.repo === input.repo && j.id === input.job ? j.updatedAt : o?.jobs.find((x) => x.repo === input.repo && x.id === input.job)?.updatedAt ?? null
  } else jobCount = o?.repos.find((r) => r.path === input.repo)?.jobCount ?? 0
  const key = lockKey(input)
  set(locks, [...read(locks).filter((l) => l.key !== key), { key, updatedAt, jobCount, until: Date.now() + LOCK_MS }])
  setTimeout(() => {
    set(now, Date.now())
    pruneLocks()
  }, LOCK_MS + 50)
}

/** Status do job no idioma atual; running com o processo morto aparece como parado. */
function jobStatus(t: T, j: JobSummary): { label: string; tone: Tone } {
  if (j.status === 'running' && j.alive === false) return { label: t.jobStatus.stopped, tone: 'warning' }
  const label = (t.jobStatus as Record<string, string>)[j.status] ?? j.statusLabel
  return { label, tone: j.tone }
}

const msg = (e: unknown) => (e instanceof Error ? e.message : String(e))

async function refresh(force = false): Promise<void> {
  try {
    const next = await plugin.request('factory.overview')
    set(loadError, null)
    const prev = read(overview)
    if (force || !prev || prev.signature !== next.signature || prev.repos.length !== next.repos.length) {
      set(overview, next)
      const v = read(view)
      if (v.kind === 'job') await loadJob(v.repo, v.id)
      pruneLocks()
    } else {
      const v = read(view)
      const j = read(job)
      if (v.kind === 'job' && j?.status === 'running') await loadJob(v.repo, v.id) // durações correndo
    }
  } catch (e) {
    set(loadError, msg(e))
  }
}

async function loadJob(repo: string, id: string): Promise<void> {
  try {
    set(job, await plugin.request('factory.job', { repo, id }))
  } catch (e) {
    set(notice, { tone: 'danger', text: msg(e) })
  }
}

async function openJob(j: { repo: string; id: string }): Promise<void> {
  set(job, null)
  set(confirm, null)
  set(infoText, '')
  set(notice, null)
  set(view, { kind: 'job', repo: j.repo, id: j.id })
  await loadJob(j.repo, j.id)
}

function back(): void {
  set(view, { kind: 'list' })
  set(job, null)
  set(confirm, null)
  set(notice, null)
}

async function openArtifact(path: string): Promise<void> {
  const j = read(job)
  if (!j) return
  try {
    const r = await plugin.request('factory.openArtifact', { repo: j.repo, id: j.id, path })
    set(notice, r.ok ? null : { tone: 'danger', text: useT().fmt(useT().openFailed, { path, error: r.error ?? r.via }) })
  } catch (e) {
    set(notice, { tone: 'danger', text: msg(e) })
  }
}

async function openReport(): Promise<void> {
  const j = read(job)
  if (!j) return
  try {
    const r = await plugin.request('factory.openReport', { repo: j.repo, id: j.id })
    set(notice, r.ok ? null : { tone: 'danger', text: useT().fmt(useT().reportFailed, { error: r.error ?? r.via }) })
  } catch (e) {
    set(notice, { tone: 'danger', text: msg(e) })
  }
}

/** Acrescenta --info só quando há texto (plugin.request só leva JSON: nada de undefined). */
function withInfo(input: Extract<CommandInput, { kind: 'resume' }>): CommandInput {
  const info = read(infoText).trim()
  return info ? { ...input, info } : input
}

/** Primeiro passo de qualquer ação que roda a fábrica: mostra o comando e pede confirmação. */
async function ask(input: CommandInput, label: string): Promise<void> {
  try {
    const p = await plugin.request('factory.preview', input)
    set(confirm, { input, display: p.display, label })
    set(notice, null)
  } catch (e) {
    set(notice, { tone: 'danger', text: msg(e) })
  }
}

async function launch(): Promise<void> {
  const c = read(confirm)
  if (!c || read(busy) || isLocked(lockKey(c.input))) return
  set(busy, true)
  try {
    const r = await plugin.request('factory.launch', c.input)
    lockAfterLaunch(c.input)
    set(confirm, null)
    set(notice, { tone: 'success', text: useT().sent, code: r.display })
    if (c.input.kind === 'run') set(newCard, '')
    if (c.input.kind === 'resume') set(infoText, '')
  } catch (e) {
    set(notice, { tone: 'danger', text: msg(e) })
  } finally {
    set(busy, false)
  }
}

async function startNew(): Promise<void> {
  set(notice, null)
  set(confirm, null)
  set(view, { kind: 'new' })
  const repos = read(overview)?.repos.filter((r) => r.initialized) ?? []
  // Padrão: o repo do job mais recente (quem usa a fábrica num repo tende a continuar nele)
  const newest = read(overview)?.jobs[0]?.repo
  const first = repos.find((r) => r.path === newest) ?? repos[0]
  if (!repos.some((r) => r.path === read(newRepo)) && first) set(newRepo, first.path)
  if (read(newRepo)) await loadTypes(read(newRepo))
}

async function loadTypes(repo: string): Promise<void> {
  set(types, null)
  try {
    const r = await plugin.request('factory.types', { repo })
    set(types, { list: r.types, ...(r.cliError ? { cliError: r.cliError } : {}) })
    if (!r.types.some((t) => t.type === read(newType))) set(newType, r.types[0]?.type ?? '')
  } catch (e) {
    set(types, { list: [], cliError: msg(e) })
  }
}

async function loadConfig(): Promise<void> {
  try {
    const c = await plugin.request('factory.config')
    set(langSetting, c.language ?? 'auto')
  } catch {}
}

export function setup(ctx: PanelContext): void {
  void loadConfig()
  void refresh(true)
  ctx.subscriptions.push(
    plugin.on('factory.config', (c) => set(langSetting, c.language ?? 'auto'))
  )
  ctx.subscriptions.push(
    plugin.on('factory.show', (p) => {
      if (p.repo && p.id) void openJob({ repo: p.repo, id: p.id })
      else if (p.view === 'new') void startNew()
      else back()
    })
  )
  const timer = setInterval(() => {
    if (read(ctx.visible)) void refresh()
  }, POLL_MS)
  const clock = setInterval(() => {
    if (!read(ctx.visible)) return
    set(now, Date.now())
    pruneLocks()
  }, CLOCK_MS)
  ctx.subscriptions.push({ dispose: () => clearInterval(timer) }, { dispose: () => clearInterval(clock) })
}

// ------------------------------------------------------------------ telas

function Header({ title, onBack }: { title: string; onBack?: () => void }) {
  const t = useT()
  return (
    <Row justify="between" align="center">
      <Row gap="xs" align="center">
        {onBack ? (
          <Button variant="ghost" size="sm" onPress={onBack}>
            {t.jobs}
          </Button>
        ) : null}
        {onBack ? <Text muted>/</Text> : null}
        <Heading level={2}>{title}</Heading>
      </Row>
      <Row gap="xs">
        <IconButton icon="refresh" label={t.refresh} variant="ghost" size="sm" onPress={() => refresh(true)} />
        {onBack ? null : <IconButton icon="add" label={t.newJob} variant="ghost" size="sm" onPress={startNew} />}
      </Row>
    </Row>
  )
}

function NoticeView() {
  const n = read(notice)
  if (!n) return null
  return (
    <Callout tone={n.tone}>
      <Stack gap="xs">
        <Text>{n.text}</Text>
        {n.code ? <Code block>{n.code}</Code> : null}
      </Stack>
    </Callout>
  )
}

function ConfirmView() {
  const c = read(confirm)
  const t = useT()
  if (!c) return null
  return (
    <Callout tone="accent" title={c.label}>
      <Stack gap="sm">
        <Text size="sm">{t.confirmIntro}</Text>
        <Code block>{c.display}</Code>
        <Row gap="xs">
          <Button tone="accent" icon="terminal" disabled={read(busy) || isLocked(lockKey(c.input))} onPress={launch}>
            {t.runInTerminal}
          </Button>
          <Button variant="ghost" onPress={() => set(confirm, null)}>
            {t.cancel}
          </Button>
        </Row>
      </Stack>
    </Callout>
  )
}

function JobList() {
  const t = useT()
  const o = read(overview)
  const err = read(loadError)
  const clock = read(now)
  if (!o) return err ? <Callout tone="danger" title={t.loadErrorTitle}>{err}</Callout> : <Skeleton lines={4} label={t.loadingJobs} />
  const withJobs = o.repos.filter((r) => r.jobCount > 0)
  return (
    <Stack gap="md">
      {err ? <Callout tone="danger">{err}</Callout> : null}
      {o.errors.map((e) => (
        <Callout key={e} tone="warning">
          {e}
        </Callout>
      ))}
      {withJobs.length === 0 ? (
        <EmptyState icon="hammer" title={t.emptyTitle} description={t.emptyDescription} />
      ) : (
        withJobs.map((r) => (
          <Stack key={r.path} gap="xs">
            <Row gap="xs" align="center">
              <Text weight="semibold">{r.name}</Text>
              <Text size="xs" muted>
                {t.plural(t.nJobs, r.jobCount)}
              </Text>
            </Row>
            <List label={t.fmt(t.jobsIn, { repo: r.name })}>
              {o.jobs
                .filter((j) => j.repo === r.path)
                .map((j) => {
                  const st = jobStatus(t, j)
                  return (
                    <ListItem key={j.id} title={j.title} icon={j.waiting ? 'bell' : 'hammer'} onPress={() => openJob(j)}>
                      <Row gap="xs" align="center" wrap>
                        <Badge tone={st.tone}>{st.label}</Badge>
                        <Text size="xs" muted>
                          {j.type} · {t.plural(t.nRounds, j.rounds)} · {t.ago(j.updatedAt, clock)}
                        </Text>
                      </Row>
                    </ListItem>
                  )
                })}
            </List>
          </Stack>
        ))
      )}
    </Stack>
  )
}

function DecisionView({ j }: { j: JobDetail }) {
  const t = useT()
  const locked = isLocked(`${j.repo}\0${j.id}`)
  const waiting = locked ? (
    <Text size="xs" muted>
      {t.waitingUpdate}
    </Text>
  ) : null
  if (j.status === 'running' && j.alive === false) {
    return (
      <Callout tone="warning" title={t.stoppedTitle} icon="warning">
        <Stack gap="sm">
          <Text size="sm">{t.stoppedHint}</Text>
          <Button
            tone="accent"
            icon="play"
            disabled={locked}
            onPress={() => ask({ kind: 'resume', repo: j.repo, job: j.id, force: true }, t.resumeForce)}
          >
            {t.resume}
          </Button>
          {waiting}
        </Stack>
      </Callout>
    )
  }
  if (j.decision) {
    const d = j.decision
    return (
      <Callout tone="warning" title={t.decisionTitle} icon="bell">
        <Stack gap="sm">
          <Text>{d.question}</Text>
          <Textarea label={t.commentLabel} rows={2} value={read(infoText)} onChange={(v) => set(infoText, v)} />
          <Row gap="xs" wrap>
            {d.options.map((opt) => (
              <Button
                key={opt}
                tone={opt === 'approve' ? 'success' : opt === 'reject' ? 'danger' : 'neutral'}
                variant={opt === 'approve' ? 'solid' : 'outline'}
                disabled={locked}
                onPress={() => ask(withInfo({ kind: 'resume', repo: j.repo, job: j.id, answer: opt }), t.fmt(t.answerLabel, { option: opt }))}
              >
                {opt}
              </Button>
            ))}
          </Row>
          {waiting}
        </Stack>
      </Callout>
    )
  }
  if (j.needsInfo) {
    return (
      <Callout tone="warning" title={j.status === 'needs_info' ? t.needsInfoTitle : t.notReproducedTitle} icon="info">
        <Stack gap="sm">
          {j.reason ? <Text>{j.reason}</Text> : null}
          <Textarea
            label={t.missingLabel}
            rows={4}
            placeholder={t.missingPlaceholder}
            value={read(infoText)}
            onChange={(v) => set(infoText, v)}
          />
          <Button
            tone="accent"
            disabled={locked || !read(infoText).trim()}
            onPress={() => ask({ kind: 'resume', repo: j.repo, job: j.id, info: read(infoText) }, t.resumeWithInfo)}
          >
            {t.resumeJob}
          </Button>
          {waiting}
        </Stack>
      </Callout>
    )
  }
  if (j.canRetry) {
    return (
      <Callout tone="danger" title={t.failedTitle} icon="error">
        <Stack gap="sm">
          <Text size="sm">{t.retryHint}</Text>
          <Textarea label={t.guidanceLabel} rows={2} value={read(infoText)} onChange={(v) => set(infoText, v)} />
          <Button
            tone="accent"
            icon="refresh"
            disabled={locked}
            onPress={() => ask(withInfo({ kind: 'resume', repo: j.repo, job: j.id }), t.retry)}
          >
            {t.retry}
          </Button>
          {waiting}
        </Stack>
      </Callout>
    )
  }
  return null
}

function JobView() {
  const t = useT()
  const j = read(job)
  const clock = read(now)
  if (!j) return read(notice) ? <NoticeView /> : <Skeleton lines={6} label={t.loadingJob} />
  const st = jobStatus(t, j)
  const items = [
    { label: t.status, value: st.label, tone: st.tone },
    { label: t.type, value: j.type },
    { label: t.rounds, value: j.rounds },
    { label: t.repo, value: j.repoName },
    { label: t.branch, value: j.head ?? '-', code: true },
    { label: t.base, value: j.base ?? '-', code: true },
    { label: t.orcaRun, value: j.runId ?? '-', code: true }
  ]
  if (j.pr) items.push({ label: t.pr, value: j.pr.url ?? (j.pr.status === 'not_opened' ? t.prNotOpened : j.pr.status) })
  const stageLabel = (s: { status: string; statusLabel: string }) => (t.stageStatus as Record<string, string>)[s.status] ?? s.statusLabel
  return (
    <Stack gap="md">
      <Stack gap="xs">
        <Text weight="semibold">{j.title}</Text>
        <Row gap="xs" align="center">
          <Badge tone={st.tone}>{st.label}</Badge>
          <Text size="xs" muted>
            {t.fmt(t.updated, { id: j.id, time: t.ago(j.updatedAt, clock) })}
          </Text>
        </Row>
      </Stack>
      {j.reason && !j.needsInfo ? (
        <Callout tone={st.tone === 'success' ? 'neutral' : st.tone} title={t.reason}>
          {j.reason}
        </Callout>
      ) : null}
      <DecisionView j={j} />
      <ConfirmView />
      <NoticeView />
      <Table
        label={t.stages}
        maxHeight="md"
        columns={[
          { key: 'etapa', label: t.stage, minWidth: 'xs' },
          { key: 'papel', label: t.role, hideBelow: 'md' },
          { key: 'agente', label: t.agent, hideBelow: 'sm' },
          { key: 'veredito', label: t.verdict },
          { key: 'status', label: t.status, hideBelow: 'md' },
          { key: 'duracao', label: t.duration, align: 'end' }
        ]}
        rows={j.stages.map((s) => ({
          key: s.key,
          cells: {
            etapa: `${s.round ? `r${s.round} ` : ''}${s.id}`,
            papel: s.role === 'engine' ? 'gate' : s.role,
            agente: s.agent ?? (s.role === 'engine' ? 'script' : '-'),
            veredito: s.verdict ?? '-',
            status: stageLabel(s),
            duracao: s.duration
          },
          disabled: !s.artifact
        }))}
        emptyText={t.noStages}
        onRowAction={({ key }) => {
          const s = j.stages.find((x) => x.key === key)
          if (s?.artifact) void openArtifact(s.artifact)
        }}
      />
      <Text size="xs" muted>
        {t.stagesHint}
      </Text>
      <Stack gap="xs">
        <Text weight="medium">{t.artifacts}</Text>
        {j.report ? (
          <Button icon="globe" tone="accent" onPress={openReport}>
            {t.openReport}
          </Button>
        ) : null}
        <Row gap="xs" wrap>
          {j.artifacts.map((a) => (
            <Button key={a} size="sm" variant="outline" icon="file-text" onPress={() => openArtifact(a)}>
              {a}
            </Button>
          ))}
        </Row>
      </Stack>
      <KeyValue label={t.details} items={items} />
    </Stack>
  )
}

function NewJobView() {
  const tr = useT()
  const o = read(overview)
  const repos = o?.repos.filter((r) => r.initialized) ?? []
  const t = read(types)
  const repo = read(newRepo)
  const type = read(newType)
  const card = read(newCard)
  const lang = read(newLang) ?? tr.lang
  const locked = isLocked(`run\0${repo}`)
  if (!repos.length) {
    return <EmptyState icon="folder" title={tr.noReposTitle} description={tr.noReposDescription} />
  }
  return (
    <Stack gap="md">
      <Select
        label={tr.repo}
        value={repo}
        options={repos.map((r) => ({ value: r.path, label: r.name }))}
        onChange={(v) => {
          set(newRepo, v)
          set(confirm, null)
          void loadTypes(v)
        }}
      />
      {t === null ? (
        <Skeleton lines={1} label={tr.loadingTypes} />
      ) : (
        <Select
          label={tr.type}
          value={type}
          placeholder={tr.typePlaceholder}
          options={t.list.map((x) => ({ value: x.type, label: x.type }))}
          onChange={(v) => set(newType, v)}
        />
      )}
      {t?.cliError ? (
        <Text size="xs" muted>
          {tr.fmt(tr.typesFallback, { detail: t.cliError })}
        </Text>
      ) : null}
      <Textarea label={tr.card} rows={10} placeholder={tr.cardPlaceholder} value={card} onChange={(v) => set(newCard, v)} />
      <Select
        label={tr.artifactLanguage}
        value={lang}
        options={[{ value: 'auto', label: tr.languageDefault }, ...LANGS.map((l) => ({ value: l, label: LANG_NAMES[l] }))]}
        onChange={(v) => set(newLang, v)}
      />
      <Button
        tone="accent"
        icon="play"
        disabled={locked || !repo || !type || !card.trim()}
        onPress={() => ask({ kind: 'run', repo, type, card, ...(lang !== 'auto' ? { lang } : {}) }, tr.startJobConfirm)}
      >
        {tr.startJob}
      </Button>
      {locked ? (
        <Text size="xs" muted>
          {tr.waitingUpdate}
        </Text>
      ) : null}
      <ConfirmView />
      <NoticeView />
      <Text size="xs" muted>
        {tr.newJobHint}
      </Text>
    </Stack>
  )
}

export default function Panel() {
  const t = useT()
  const v = read(view)
  return (
    <Box padding="none" gap="md">
      {v.kind === 'list' ? (
        <Stack gap="md">
          <Header title={t.title} />
          <NoticeView />
          <JobList />
        </Stack>
      ) : v.kind === 'job' ? (
        <Stack gap="md">
          <Header title={t.job} onBack={back} />
          <JobView />
        </Stack>
      ) : (
        <Stack gap="md">
          <Header title={t.newJob} onBack={back} />
          <NewJobView />
        </Stack>
      )}
    </Box>
  )
}
