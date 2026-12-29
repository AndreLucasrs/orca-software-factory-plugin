// `orca plugin check` renderiza o painel com o worker de verdade num host falso. Sem projetos, o
// painel mostra o estado vazio; com um projeto inexistente, também (nenhum factory/jobs).
import { defineCheck } from 'orca/testing'

export default defineCheck({
  vazio: { results: { 'project.list': { projects: [], truncated: false }, 'workspace.list': { workspaces: [], truncated: false } } },
  semFabrica: {
    results: {
      'project.list': { projects: [{ id: 'p', name: 'repo', kind: 'git', hostId: 'local', path: '/nao/existe' }], truncated: false },
      'workspace.list': { workspaces: [], truncated: false }
    }
  }
})
