// O job real do sandbox (feature aprovada numa rodada), com os caminhos trocados por /repos e /workspaces.
export const SANDBOX_JOB = {
  "id": "adicionar-capitalize-em-src-strings-js",
  "type": "feature",
  "title": "Adicionar capitalize em src/strings.js",
  "card": "Adicionar capitalize em src/strings.js\n\nComo pessoa desenvolvedora, quero uma função `capitalize(text)` exportada de `src/strings.js` que deixe a primeira letra maiúscula e o resto como está.\n\nCritérios de aceite:\n- `capitalize('hello world')` devolve `'Hello world'`.\n- `capitalize('')` devolve `''`.\n- Testes em `test/strings.test.js`; `npm test` passa.",
  "base": "main",
  "head": "factory/adicionar-capitalize-em-src-strings-js",
  "status": "approved",
  "rounds": 1,
  "branch": "factory/adicionar-capitalize-em-src-strings-js",
  "headSha": "aff86dcaf4f4d93919df62e440241cb310a13bc4",
  "worktree": "/workspaces/factory-sandbox/factory-adicionar-capitalize-em-src-strings-js",
  "jobDir": "/repos/factory-sandbox/factory/jobs/adicionar-capitalize-em-src-strings-js",
  "factory": {
    "id": "feature",
    "file": "/repos/shine-software-factory/factories/feature.json"
  },
  "roles": {
    "intake": {
      "agent": "claude",
      "model": null
    },
    "spec": {
      "agent": "claude",
      "model": null
    },
    "builder": {
      "agent": "claude",
      "model": null
    },
    "reviewer-code": {
      "agent": "antigravity",
      "model": null
    },
    "reviewer-security": {
      "agent": "antigravity",
      "model": null
    },
    "reviewer-ux": {
      "agent": "antigravity",
      "model": null
    },
    "approver": {
      "agent": "claude",
      "model": null
    },
    "narrator": {
      "agent": "claude",
      "model": null
    }
  },
  "orca": {
    "runId": "run_df89f768235d",
    "gates": []
  },
  "stages": [
    {
      "id": "intake",
      "role": "intake",
      "round": null,
      "agent": "claude",
      "model": null,
      "artifact": "intake.md",
      "status": "passed",
      "startedAt": "2026-12-29T13:58:16.260Z",
      "taskId": "task_2b2bebb68766",
      "dispatchId": "ctx_5e3c54a182a3",
      "taskStatus": "completed",
      "endedAt": "2026-12-29T13:58:36.322Z",
      "verdict": "ACCEPT"
    },
    {
      "id": "spec",
      "role": "spec",
      "round": null,
      "agent": "claude",
      "model": null,
      "artifact": "spec.md",
      "status": "passed",
      "startedAt": "2026-12-29T13:58:36.348Z",
      "taskId": "task_1e45ad2618a1",
      "dispatchId": "ctx_0530630e444e",
      "taskStatus": "completed",
      "endedAt": "2026-12-29T13:59:14.353Z",
      "verdict": "READY"
    },
    {
      "id": "build",
      "role": "builder",
      "round": 1,
      "agent": "claude",
      "model": null,
      "artifact": "round-1/build.md",
      "status": "passed",
      "startedAt": "2026-12-29T13:59:14.382Z",
      "taskId": "task_55251120b764",
      "dispatchId": "ctx_dbc19c686168",
      "taskStatus": "completed",
      "endedAt": "2026-12-29T13:59:48.314Z",
      "verdict": "DONE"
    },
    {
      "id": "gate",
      "role": "engine",
      "round": 1,
      "status": "passed",
      "verdict": "PASS",
      "artifact": "round-1/gate.txt"
    },
    {
      "id": "review",
      "role": "reviewer-code",
      "round": 1,
      "agent": "antigravity",
      "model": null,
      "artifact": "round-1/review-reviewer-code.md",
      "status": "passed",
      "startedAt": "2026-12-29T13:59:48.828Z",
      "taskId": "task_5c2740783234",
      "dispatchId": "ctx_d57e8b564278",
      "taskStatus": "completed",
      "endedAt": "2026-12-29T14:00:52.077Z",
      "verdict": "PASS"
    },
    {
      "id": "approve",
      "role": "approver",
      "round": null,
      "agent": "claude",
      "model": null,
      "artifact": "decision.md",
      "status": "passed",
      "startedAt": "2026-12-29T14:00:52.109Z",
      "taskId": "task_ead745348cac",
      "dispatchId": "ctx_e1ca3a0e1566",
      "taskStatus": "completed",
      "endedAt": "2026-12-29T14:01:17.231Z",
      "verdict": "APPROVE"
    },
    {
      "id": "narrate",
      "role": "narrator",
      "round": null,
      "agent": "claude",
      "model": null,
      "artifact": "narrative.md",
      "status": "passed",
      "startedAt": "2026-12-29T14:01:17.489Z",
      "taskId": "task_f8cf42922877",
      "dispatchId": "ctx_9470d284b985",
      "taskStatus": "completed",
      "endedAt": "2026-12-29T14:04:03.390Z",
      "verdict": "DONE"
    }
  ],
  "reason": null,
  "createdAt": "2026-12-29T13:58:15.968Z",
  "updatedAt": "2026-12-29T14:04:03.541Z",
  "workDir": "/workspaces/factory-sandbox/factory-adicionar-capitalize-em-src-strings-js/factory/jobs/adicionar-capitalize-em-src-strings-js",
  "fields": {
    "RISK": "low",
    "SURFACES": "none"
  },
  "surfaces": [],
  "reviews": [
    {
      "role": "reviewer-code",
      "verdict": "PASS",
      "artifact": "round-1/review-reviewer-code.md",
      "round": 1
    }
  ],
  "passed": true,
  "endedAt": "2026-12-29T14:01:17.273Z",
  "pr": {
    "status": "not_opened",
    "hint": "factory run ... --open-pr, ou faça push de factory/adicionar-capitalize-em-src-strings-js e abra a PR em rascunho"
  },
  "report": "report.html",
  "reportNarrative": "narrative.json"
} as const

export const sandboxJob = (): Record<string, unknown> => JSON.parse(JSON.stringify(SANDBOX_JOB))

/** Arquivos da pasta do job, como listFiles devolve (sem .tasks). */
export const SANDBOX_FILES = [
  "decision.md", "diagrams/architecture.excalidraw", "intake.md", "job.json", "lens.json", "narrative.json",
  "narrative.md", "report.html", "round-1/build.md", "round-1/gate.txt", "round-1/review-reviewer-code.md", "spec.md"
]
