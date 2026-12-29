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
  Heading,
  IconButton,
  KeyValue,
  List,
  ListItem,
  plugin,
  read,
  RelativeTime,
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
import type { CommandInput, FactoryType, JobDetail, JobSummary, Overview } from './protocol'

type View = { kind: 'list' } | { kind: 'job'; repo: string; id: string } | { kind: 'new' }
type Notice = { tone: 'success' | 'danger' | 'warning' | 'neutral'; text: string; code?: string } | null

const POLL_MS = 4000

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
const types = atom<{ list: FactoryType[]; note?: string } | null>(null)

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
    set(notice, r.ok ? null : { tone: 'danger', text: `Não abriu ${path}: ${r.error ?? r.via}` })
  } catch (e) {
    set(notice, { tone: 'danger', text: msg(e) })
  }
}

async function openReport(): Promise<void> {
  const j = read(job)
  if (!j) return
  try {
    const r = await plugin.request('factory.openReport', { repo: j.repo, id: j.id })
    set(notice, r.ok ? null : { tone: 'danger', text: `Não abriu o relatório: ${r.error ?? r.via}` })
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
  if (!c || read(busy)) return
  set(busy, true)
  try {
    const r = await plugin.request('factory.launch', c.input)
    set(confirm, null)
    set(notice, { tone: 'success', text: 'Enviado para um terminal do Orca no repo. Acompanhe as etapas no kanban de agentes.', code: r.display })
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
    set(types, { list: r.types, note: r.note })
    if (!r.types.some((t) => t.type === read(newType))) set(newType, r.types[0]?.type ?? '')
  } catch (e) {
    set(types, { list: [], note: msg(e) })
  }
}

export function setup(ctx: PanelContext): void {
  void refresh(true)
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
  ctx.subscriptions.push({ dispose: () => clearInterval(timer) })
}

// ------------------------------------------------------------------ telas

function Header({ title, onBack }: { title: string; onBack?: () => void }) {
  return (
    <Row justify="between" align="center">
      <Row gap="xs" align="center">
        {onBack ? (
          <Button variant="ghost" size="sm" onPress={onBack}>
            Jobs
          </Button>
        ) : null}
        {onBack ? <Text muted>/</Text> : null}
        <Heading level={2}>{title}</Heading>
      </Row>
      <Row gap="xs">
        <IconButton icon="refresh" label="Atualizar" variant="ghost" size="sm" onPress={() => refresh(true)} />
        {onBack ? null : <IconButton icon="add" label="Novo job" variant="ghost" size="sm" onPress={startNew} />}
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
  if (!c) return null
  return (
    <Callout tone="accent" title={c.label}>
      <Stack gap="sm">
        <Text size="sm">Abre um terminal do Orca no repo e roda:</Text>
        <Code block>{c.display}</Code>
        <Row gap="xs">
          <Button tone="accent" icon="terminal" disabled={read(busy)} onPress={launch}>
            Rodar no terminal
          </Button>
          <Button variant="ghost" onPress={() => set(confirm, null)}>
            Cancelar
          </Button>
        </Row>
      </Stack>
    </Callout>
  )
}

function JobList() {
  const o = read(overview)
  const err = read(loadError)
  if (!o) return err ? <Callout tone="danger" title="Erro ao ler os jobs">{err}</Callout> : <Skeleton lines={4} label="Carregando jobs" />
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
        <EmptyState
          icon="hammer"
          title="Nenhum job da fábrica"
          description="Nenhum projeto aberto no Orca tem factory/jobs/. Rode factory init num repo e comece um job pelo botão +."
        />
      ) : (
        withJobs.map((r) => (
          <Stack key={r.path} gap="xs">
          <Row gap="xs" align="center">
            <Text weight="semibold">{r.name}</Text>
            <Text size="xs" muted>
              {r.jobCount} {r.jobCount === 1 ? 'job' : 'jobs'}
            </Text>
          </Row>
          <List label={`Jobs de ${r.name}`}>
            {o.jobs
              .filter((j) => j.repo === r.path)
              .map((j) => (
                <ListItem key={j.id} title={j.title} icon={j.waiting ? 'bell' : 'hammer'} onPress={() => openJob(j)}>
                  <Row gap="xs" align="center" wrap>
                    <Badge tone={j.tone}>{j.statusLabel}</Badge>
                    <Text size="xs" muted>
                      {j.type} · {j.rounds} {j.rounds === 1 ? 'rodada' : 'rodadas'} · <RelativeTime at={j.updatedAt} muted />
                    </Text>
                  </Row>
                </ListItem>
              ))}
          </List>
          </Stack>
        ))
      )}
    </Stack>
  )
}

function DecisionView({ j }: { j: JobDetail }) {
  if (j.decision) {
    const d = j.decision
    return (
      <Callout tone="warning" title="Decisão pendente" icon="bell">
        <Stack gap="sm">
          <Text>{d.question}</Text>
          <Textarea
            label="Comentário (opcional, vai como --info)"
            rows={2}
            value={read(infoText)}
            onChange={(v) => set(infoText, v)}
          />
          <Row gap="xs" wrap>
            {d.options.map((opt) => (
              <Button
                key={opt}
                tone={opt === 'approve' ? 'success' : opt === 'reject' ? 'danger' : 'neutral'}
                variant={opt === 'approve' ? 'solid' : 'outline'}
                onPress={() =>
                  ask(withInfo({ kind: 'resume', repo: j.repo, job: j.id, answer: opt }), `Responder "${opt}"`)
                }
              >
                {opt}
              </Button>
            ))}
          </Row>
        </Stack>
      </Callout>
    )
  }
  if (j.needsInfo) {
    return (
      <Callout tone="warning" title={j.status === 'needs_info' ? 'A fábrica precisa de mais informação' : 'O bug não foi reproduzido'} icon="info">
        <Stack gap="sm">
          {j.reason ? <Text>{j.reason}</Text> : null}
          <Textarea
            label="O que faltava"
            rows={4}
            placeholder="Complete o card com o que foi pedido"
            value={read(infoText)}
            onChange={(v) => set(infoText, v)}
          />
          <Button
            tone="accent"
            disabled={!read(infoText).trim()}
            onPress={() => ask({ kind: 'resume', repo: j.repo, job: j.id, info: read(infoText) }, 'Retomar com a informação')}
          >
            Retomar o job
          </Button>
        </Stack>
      </Callout>
    )
  }
  if (j.canRetry) {
    return (
      <Callout tone="danger" title="O job falhou" icon="error">
        <Stack gap="sm">
          <Text size="sm">Tentar de novo recomeça da etapa que falhou, na mesma worktree e na mesma Run.</Text>
          <Textarea
            label="Orientação (opcional, vai como --info)"
            rows={2}
            value={read(infoText)}
            onChange={(v) => set(infoText, v)}
          />
          <Button
            tone="accent"
            icon="refresh"
            onPress={() =>
              ask(withInfo({ kind: 'resume', repo: j.repo, job: j.id }), 'Tentar de novo')
            }
          >
            Tentar de novo
          </Button>
        </Stack>
      </Callout>
    )
  }
  return null
}

function JobView() {
  const j = read(job)
  if (!j) return read(notice) ? <NoticeView /> : <Skeleton lines={6} label="Carregando o job" />
  const items = [
    { label: 'Status', value: j.statusLabel, tone: j.tone },
    { label: 'Tipo', value: j.type },
    { label: 'Rodadas', value: j.rounds },
    { label: 'Repo', value: j.repoName },
    { label: 'Branch', value: j.head ?? '-', code: true },
    { label: 'Base', value: j.base ?? '-', code: true },
    { label: 'Run do Orca', value: j.runId ?? '-', code: true }
  ]
  if (j.pr) items.push({ label: 'PR', value: j.pr.url ?? (j.pr.status === 'not_opened' ? 'não aberta (sem --open-pr)' : j.pr.status) })
  return (
    <Stack gap="md">
      <Stack gap="xs">
        <Text weight="semibold">{j.title}</Text>
        <Row gap="xs" align="center">
          <Badge tone={j.tone}>{j.statusLabel}</Badge>
          <Text size="xs" muted>
            {j.id} · atualizado <RelativeTime at={j.updatedAt} muted />
          </Text>
        </Row>
      </Stack>
      {j.reason && !j.needsInfo ? (
        <Callout tone={j.tone === 'success' ? 'neutral' : j.tone} title="Motivo">
          {j.reason}
        </Callout>
      ) : null}
      <DecisionView j={j} />
      <ConfirmView />
      <NoticeView />
      <Table
        label="Etapas"
        maxHeight="md"
        columns={[
          { key: 'etapa', label: 'Etapa', minWidth: 'xs' },
          { key: 'papel', label: 'Papel', hideBelow: 'md' },
          { key: 'agente', label: 'Agente', hideBelow: 'sm' },
          { key: 'veredito', label: 'Veredito' },
          { key: 'status', label: 'Status', hideBelow: 'md' },
          { key: 'duracao', label: 'Duração', align: 'end' }
        ]}
        rows={j.stages.map((s) => ({
          key: s.key,
          cells: {
            etapa: `${s.round ? `r${s.round} ` : ''}${s.id}`,
            papel: s.role === 'engine' ? 'gate' : s.role,
            agente: s.agent ?? (s.role === 'engine' ? 'script' : '-'),
            veredito: s.verdict ?? '-',
            status: s.statusLabel,
            duracao: s.duration
          },
          disabled: !s.artifact
        }))}
        emptyText="Nenhuma etapa ainda"
        onRowAction={({ key }) => {
          const s = j.stages.find((x) => x.key === key)
          if (s?.artifact) void openArtifact(s.artifact)
        }}
      />
      <Text size="xs" muted>
        Enter ou duplo clique numa etapa abre o artefato dela no editor.
      </Text>
      <Stack gap="xs">
        <Text weight="medium">Artefatos</Text>
        {j.report ? (
          <Button icon="globe" tone="accent" onPress={openReport}>
            Abrir relatório (report.html)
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
      <KeyValue label="Detalhes" items={items} />
    </Stack>
  )
}

function NewJobView() {
  const o = read(overview)
  const repos = o?.repos.filter((r) => r.initialized) ?? []
  const t = read(types)
  const repo = read(newRepo)
  const type = read(newType)
  const card = read(newCard)
  if (!repos.length) {
    return (
      <EmptyState
        icon="folder"
        title="Nenhum repo com a fábrica instalada"
        description="Rode factory init <repo>, faça commit de factory/ e abra o repo como projeto no Orca."
      />
    )
  }
  return (
    <Stack gap="md">
      <Select
        label="Repo"
        value={repo}
        options={repos.map((r) => ({ value: r.path, label: r.name }))}
        onChange={(v) => {
          set(newRepo, v)
          set(confirm, null)
          void loadTypes(v)
        }}
      />
      {t === null ? (
        <Skeleton lines={1} label="Carregando os tipos" />
      ) : (
        <Select
          label="Tipo"
          value={type}
          placeholder="Escolha o tipo de fábrica"
          options={t.list.map((x) => ({ value: x.type, label: x.type }))}
          onChange={(v) => set(newType, v)}
        />
      )}
      {t?.note ? (
        <Text size="xs" muted>
          {t.note}
        </Text>
      ) : null}
      <Textarea
        label="Card"
        rows={10}
        placeholder={'Título do card na primeira linha\n\nDescrição e critérios de aceite'}
        value={card}
        onChange={(v) => set(newCard, v)}
      />
      <Button
        tone="accent"
        icon="play"
        disabled={!repo || !type || !card.trim()}
        onPress={() => ask({ kind: 'run', repo, type, card }, 'Começar o job')}
      >
        Começar job
      </Button>
      <ConfirmView />
      <NoticeView />
      <Text size="xs" muted>
        O job roda num terminal do Orca (a Run da orquestração fica presa ao terminal que a criou). Cada etapa aparece no
        kanban de agentes.
      </Text>
    </Stack>
  )
}

export default function Panel() {
  const v = read(view)
  return (
    <Box padding="none" gap="md">
      {v.kind === 'list' ? (
        <Stack gap="md">
          <Header title="Software Factory" />
          <NoticeView />
          <JobList />
        </Stack>
      ) : v.kind === 'job' ? (
        <Stack gap="md">
          <Header title="Job" onBack={back} />
          <JobView />
        </Stack>
      ) : (
        <Stack gap="md">
          <Header title="Novo job" onBack={back} />
          <NewJobView />
        </Stack>
      )}
    </Box>
  )
}
