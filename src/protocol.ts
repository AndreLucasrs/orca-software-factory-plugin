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
  /** Só para status running: false quando o processo dono do job parou: job.process.heartbeatAt com
   *  mais de 120 s (qualquer máquina) ou, sem heartbeat, job.process.pid morto nesta máquina. null
   *  quando não se aplica ou não dá para saber. */
  alive: boolean | null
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
  /** Vazio quando o job.json não traz pergunta nem motivo (o painel já tem o título "decisão pendente"). */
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

/**
 * Erro do worker sem texto: o painel traduz `key` (tabela `workerError` em src/locales) com `params`.
 * Num erro lançado ele vai na mensagem (src/lib/errors.ts codifica e decodifica); em respostas, como campo.
 */
export type WorkerErrorKey =
  | 'repoNotOpen'
  | 'badJobId'
  | 'jobNotFound'
  | 'artifactNotFound'
  | 'reportNotFound'
  | 'badAnswer'
  | 'badKind'
  | 'badTool'
  | 'badLanguage'
  | 'badUiLang'
  | 'badLangCode'
  | 'repoRequired'
  | 'typeRequired'
  | 'cardRequired'
  | 'jobRequired'
  | 'terminalFailed'
  | 'projectsFailed'
  | 'listTimeout'
  | 'listFailed'
  | 'listBadOutput'
export type WorkerError = { key: WorkerErrorKey; params?: Record<string, string> }

export type Overview = {
  repos: RepoInfo[]
  /** Every local git project open in Orca (for `factory init` in the empty state). */
  projects: { path: string; name: string; initialized: boolean }[]
  jobs: JobSummary[]
  /** Muda quando algum job.json muda: o painel só redesenha quando ela muda. */
  signature: string
  errors: WorkerError[]
}

export type FactoryType = { type: string; file: string }

/** uiLang: idioma das mensagens do CLI (`--ui-lang`), o mesmo do painel. */
export type CommandInput =
  /** lang: idioma dos artefatos (`factory run --lang`); ausente = padrão da fábrica. */
  | { kind: 'run'; repo: string; type: string; card: string; lang?: string; uiLang?: string }
  /** force: `factory resume --force`, para um job running cujo processo morreu. */
  | { kind: 'resume'; repo: string; job: string; answer?: string; info?: string; force?: boolean; uiLang?: string }
  /** `factory init <repo>`: instala factory/checks.sh e factory.conf no repo (não faz commit). */
  | { kind: 'init'; repo: string; uiLang?: string }
  /** `npm install -g <pacote>` do factory ou do delivery-lens. */
  | { kind: 'install'; tool: 'factory' | 'delivery-lens' }

export type SetupItemId = 'factory' | 'node' | 'deliveryLens' | 'orchestration' | 'git'
/** old: Node abaixo de 24; disabled: orquestração desligada; error: achou, mas falhou; unknown: não deu para saber. */
export type SetupState = 'ok' | 'missing' | 'old' | 'disabled' | 'error' | 'unknown'
export type SetupItem = { id: SetupItemId; state: SetupState; required: boolean; detail?: string }
export type SetupStatus = {
  items: SetupItem[]
  /** Todo item obrigatório está ok. */
  ready: boolean
  /** factoryCommand é o padrão (`factory`): depois do npm install -g ele passa a valer. */
  defaultCommand: boolean
  checkedAt: number
}

/** language: idioma da interface do painel, "auto" (o do Orca) ou um código (pt, en, es, de, fr, zh, ja). */
export type Config = { factoryCommand: string; setupCommand: string; language: string }

declare module 'orca' {
  interface PluginRequests {
    'factory.overview': { output: Overview }
    'factory.job': { input: { repo: string; id: string }; output: JobDetail | null }
    'factory.types': {
      input: { repo: string }
      /** cliError: quando source é files, por que `factory list --json` não serviu (sem resposta, falhou, saída ilegível). */
      output: { types: FactoryType[]; source: 'cli' | 'files'; cliError?: WorkerError }
    }
    'factory.openArtifact': {
      input: { repo: string; id: string; path: string }
      output: { ok: boolean; via: string; error?: string }
    }
    'factory.openReport': {
      input: { repo: string; id: string }
      /** browserError: o navegador embutido não abriu e o relatório foi para o editor (via editor.open / orca file open). */
      output: { ok: boolean; via: string; error?: string; browserError?: string }
    }
    /** O comando exato que iria para o terminal (com ~ no lugar da pasta pessoal). */
    'factory.preview': { input: CommandInput; output: { line: string; display: string } }
    /** Abre um terminal do Orca no repo e roda o comando nele. */
    'factory.launch': {
      input: CommandInput
      output: { line: string; display: string; terminalId: string | null; via: string }
    }
    'factory.config': { input: Partial<Config> | undefined; output: Config }
    /** Setup check: factory, Node >= 24, delivery-lens (opcional), orquestração do Orca e git. */
    'factory.setup': { input: undefined; output: SetupStatus }
    /** Pede aos painéis abertos que mostrem um job (ou a lista, sem id). */
    'factory.show': {
      input: { repo?: string; id?: string; view?: 'list' | 'new'; setup?: boolean }
      output: { posted: boolean }
    }
  }
  interface PluginPanelEvents {
    /** As configurações mudaram (na tela de Settings ou por factory.config). */
    'factory.config': Config
    'factory.show': { repo?: string; id?: string; view?: 'list' | 'new'; setup?: boolean }
  }
}
