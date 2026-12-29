// Contrato painel <-> worker, declarado uma vez: src/panel.tsx e src/worker.ts leem daqui.
export {}

export type Tone = 'neutral' | 'accent' | 'success' | 'warning' | 'danger'

export type JobSummary = {
  /** Caminho absoluto do repo (projeto do Orca) onde fica factory/jobs/<id>/job.json. */
  repo: string
  repoName: string
  id: string
  type: string
  title: string
  status: string
  statusLabel: string
  tone: Tone
  rounds: number
  /** ms desde a época: updatedAt do job.json, ou o mtime do arquivo. */
  updatedAt: number
  /** Há uma decisão (escalated com gate) ou um pedido de informação esperando a pessoa. */
  waiting: boolean
}

export type StageRow = {
  key: string
  id: string
  round: number | null
  role: string
  agent: string | null
  verdict: string | null
  status: string
  statusLabel: string
  tone: Tone
  durationMs: number | null
  duration: string
  /** Caminho relativo à pasta do job, só quando o arquivo existe. */
  artifact: string | null
}

export type Decision = {
  question: string
  options: string[]
  gateIds: string[]
}

export type JobDetail = JobSummary & {
  reason: string | null
  base: string | null
  head: string | null
  runId: string | null
  stages: StageRow[]
  /** Arquivos .md/.txt da pasta do job, na ordem do fluxo. */
  artifacts: string[]
  /** "report.html" (relativo à pasta do job) quando existe. */
  report: string | null
  decision: Decision | null
  /** needs_info / not_reproduced: retomada pede --info. */
  needsInfo: boolean
  /** failed: `factory resume <job>` (sem --answer/--info) recomeça da etapa que falhou. */
  canRetry: boolean
  pr: { status: string; url?: string; hint?: string } | null
  card: string | null
}

export type RepoInfo = {
  path: string
  name: string
  /** Workspace do Orca cujo caminho é o do repo (para abrir terminal e arquivos). */
  workspaceId: string | null
  /** factory init já rodou (factory/checks.sh existe). */
  initialized: boolean
  jobCount: number
}

export type Overview = {
  repos: RepoInfo[]
  jobs: JobSummary[]
  /** Muda quando algum job.json muda: o painel só redesenha quando ela muda. */
  signature: string
  errors: string[]
}

export type FactoryType = { type: string; file: string }

export type CommandInput =
  | { kind: 'run'; repo: string; type: string; card: string }
  | { kind: 'resume'; repo: string; job: string; answer?: string; info?: string }

export type Config = { factoryCommand: string; setupCommand: string }

declare module 'orca' {
  interface PluginRequests {
    'factory.overview': { output: Overview }
    'factory.job': { input: { repo: string; id: string }; output: JobDetail | null }
    'factory.types': {
      input: { repo: string }
      output: { types: FactoryType[]; source: 'cli' | 'files'; note?: string }
    }
    'factory.openArtifact': {
      input: { repo: string; id: string; path: string }
      output: { ok: boolean; via: string; error?: string }
    }
    'factory.openReport': {
      input: { repo: string; id: string }
      output: { ok: boolean; via: string; error?: string }
    }
    /** O comando exato que iria para o terminal (com ~ no lugar da pasta pessoal). */
    'factory.preview': { input: CommandInput; output: { line: string; display: string } }
    /** Abre um terminal do Orca no repo e roda o comando nele. */
    'factory.launch': {
      input: CommandInput
      output: { line: string; display: string; terminalId: string | null; via: string }
    }
    'factory.config': { input: Partial<Config> | undefined; output: Config }
    /** Pede aos painéis abertos que mostrem um job (ou a lista, sem id). */
    'factory.show': { input: { repo?: string; id?: string; view?: 'list' | 'new' }; output: { posted: boolean } }
  }
  interface PluginPanelEvents {
    'factory.show': { repo?: string; id?: string; view?: 'list' | 'new' }
  }
}
