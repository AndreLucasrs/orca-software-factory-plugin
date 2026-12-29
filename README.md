# Software Factory (plugin do Orca)

Painel na barra lateral direita do [Orca](https://github.com/stablyai/orca) para a [orca-software-factory](../orca-software-factory): lista os jobs da fábrica dos projetos abertos, mostra as etapas de cada um, abre artefatos e o relatório, responde decisões pendentes e começa jobs novos num terminal do Orca.

## O que ele faz

- **Lista de jobs**: para cada projeto git aberto no Orca que tem `factory/jobs/*/job.json`, os jobs com status, tipo, rodadas e última atualização, o mais novo primeiro. Atualiza a cada 4 s enquanto o painel está visível (só redesenha quando algum `job.json` muda).
- **Detalhe do job**: etapas (etapa, rodada, papel, agente, veredito, status, duração), motivo, branch/base/Run, PR, um botão por artefato (`intake.md`, `spec.md`, `round-N/*.md`, `decision.md`…) que abre no editor do Orca, e **Abrir relatório**, que abre `report.html` no navegador embutido do Orca. Enter ou duplo clique numa etapa abre o artefato dela.
- **Decisão pendente** (`escalated`): a pergunta de `job.pending` (ou dos gates do Orca, num `job.json` antigo), um botão por opção e um comentário opcional (`--info`).
- **Precisa de informação** (`needs_info`, `not_reproduced`): caixa de texto → `factory resume <job> --info "<texto>"`.
- **Falhou** (`failed`): **Tentar de novo** → `factory resume <job>` (recomeça da etapa que falhou).
- **Novo job** (botão +): repo (os que têm `factory/checks.sh`), tipo (de `factory list --json`) e o card.

Toda ação que roda a fábrica mostra antes o comando exato e só manda para o terminal depois de **Rodar no terminal**.

## Por que um terminal do Orca

`factory run` e `factory resume` precisam rodar num terminal do Orca: a Run da orquestração fica presa ao `ORCA_TERMINAL_HANDLE` de quem a criou. O worker chama `terminal.create` (API de plugins) no workspace do repo com o comando e depois `terminal.focus`, então a pessoa acompanha o terminal e o kanban de agentes. Se o repo não tiver workspace no Orca, cai para `orca terminal create --worktree path:<repo> --command … --focus`.

A linha enviada é `cd <repo> && [preparar &&] <comando da fábrica> run|resume …`. Card, resposta e texto são citados para bash/zsh numa linha só (aspas simples, ou `$'…'` quando há quebra de linha; `!` vira `\x21`). Cards com mais de 4000 caracteres vão para um arquivo temporário e entram como `--card <arquivo>`.

## Configurações (Settings → Plugins → Software Factory)

| Chave | Padrão | Exemplo |
|---|---|---|
| `factoryCommand` | `factory` | `node ~/dev/orca-software-factory/bin/factory.js` |
| `setupCommand` | vazio | `eval "$(fnm env)" && fnm use 24 >/dev/null` |

`factory list --json` roda escondido (é só leitura) com `$SHELL -lc`. Se não responder, o painel lê os tipos das pastas de fábricas (a pasta embutida registrada em `job.json → factory.file` e `<repo>/factory/factories/`).

## APIs do Orca usadas

| Para quê | Como |
|---|---|
| Projetos e workspaces | `project.list`, `workspace.list` (`workspace:read`) |
| Abrir artefato no editor | `editor.open` + `workspace.open` (`workspace:write`); sem workspace, `orca file open` |
| Terminal para run/resume | `terminal.create`, `terminal.focus` (`terminal:send`, `workspace:write`) |
| Configurações | `orca.settings` (`settings:own`) |
| Relatório no navegador embutido | **não há API de plugin**: o worker chama `orca browser tab create --url file://… --worktree path:<repo> --focus`; se falhar, abre `report.html` no editor |
| Ler `job.json` | `node:fs` no worker (`trusted-worker`); não há API de arquivos para plugins |

## Desenvolver

```sh
orca plugin test .       # parsing do job.json, citação no bash/zsh reais, worker e painel com host falso
orca plugin check .      # renderiza o painel com o worker num host falso
orca plugin validate .
orca plugin dev load .   # precisa de --approve <fingerprint> (o comando mostra)
orca plugin dev request . factory.overview
orca plugin dev request . factory.preview --data '{"kind":"resume","repo":"/caminho/repo","job":"<id>","answer":"approve"}'
orca plugin dev request . factory.show --data '{"repo":"/caminho/repo","id":"<id>"}'   # o painel aberto mostra o job
orca plugin shot local.software-factory --width 380
```

`npx tsc -p .` precisa de `@types/node` (o worker usa `node:fs` e `node:child_process`); com ele, o projeto não tem erros de tipo.
