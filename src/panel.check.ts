// `orca plugin check` renderiza o painel com o worker de verdade num host falso. Sem projetos, o
// painel mostra o "como começar"; com um projeto sem a fábrica, também, com o botão de factory init.
// `primeiraVez` fixa o setup check (factory e delivery-lens faltando) para a foto do catálogo.
import { defineCheck } from 'orca/testing'
import type { JobSummary, SetupStatus } from './protocol'

const firstRun: SetupStatus = {
  items: [
    { id: 'factory', state: 'missing', required: true },
    { id: 'node', state: 'ok', required: true, detail: 'v24.11.0' },
    { id: 'orchestration', state: 'ok', required: true },
    { id: 'git', state: 'ok', required: true, detail: '2.47.1' },
    { id: 'deliveryLens', state: 'missing', required: false }
  ],
  ready: false,
  defaultCommand: true,
  checkedAt: 0
}

const twoProjects = {
  'project.list': {
    projects: [
      { id: 'p1', name: 'web-app', kind: 'git', hostId: 'local', path: '/repos/web-app' },
      { id: 'p2', name: 'billing-api', kind: 'git', hostId: 'local', path: '/repos/billing-api' }
    ],
    truncated: false
  },
  'workspace.list': { workspaces: [], truncated: false }
}

const now = Date.now()
const job = (id: string, title: string, type: string, status: string, tone: JobSummary['tone'], rounds: number, minutes: number, waiting = false): JobSummary => ({
  repo: '/repos/web-app',
  repoName: 'web-app',
  id,
  type,
  title,
  status,
  statusLabel: status,
  tone,
  rounds,
  updatedAt: now - minutes * 60_000,
  waiting,
  alive: status === 'running' ? true : null
})
const jobsOverview = {
  repos: [{ path: '/repos/web-app', name: 'web-app', workspaceId: 'ws1', initialized: true, jobCount: 4 }],
  projects: [{ path: '/repos/web-app', name: 'web-app', initialized: true }],
  jobs: [
    job('add-dark-mode-toggle', 'Add a dark mode toggle to settings', 'feature', 'running', 'accent', 1, 2),
    job('bug-csv-export-drops-rows', 'Bug: CSV export drops the last row', 'sustentacao', 'escalated', 'warning', 2, 18, true),
    job('rate-limit-public-api', 'Rate-limit the public API', 'feature', 'approved', 'success', 1, 95),
    job('search-by-tag', 'Search notes by tag', 'feature', 'needs_info', 'warning', 0, 240, true)
  ],
  signature: 'lista',
  errors: []
}
const ready: SetupStatus = { ...firstRun, ready: true, items: firstRun.items.map((i) => ({ ...i, state: 'ok' as const })) }

export default defineCheck({
  vazio: { results: { 'project.list': { projects: [], truncated: false }, 'workspace.list': { workspaces: [], truncated: false } } },
  semFabrica: {
    results: {
      'project.list': { projects: [{ id: 'p', name: 'repo', kind: 'git', hostId: 'local', path: '/nao/existe' }], truncated: false },
      'workspace.list': { workspaces: [], truncated: false }
    }
  },
  primeiraVez: { results: twoProjects, requests: { 'factory.setup': firstRun }, locale: 'en' },
  pronto: { results: twoProjects, requests: { 'factory.setup': ready }, locale: 'en' },
  // Para a foto do catálogo: uma lista de jobs com status variados.
  lista: {
    results: twoProjects,
    locale: 'en',
    requests: {
      'factory.setup': ready,
      'factory.overview': jobsOverview
    }
  },
  listaJa: { results: twoProjects, settings: { language: 'ja' }, requests: { 'factory.setup': ready, 'factory.overview': jobsOverview } }
})
