# Software Factory (plugin do Orca)

[English](README.md) | Português

Painel na barra lateral direita do [Orca](https://github.com/stablyai/orca) para a [orca-software-factory](https://github.com/AndreLucasrs/orca-software-factory): lista os jobs da fábrica dos projetos abertos, mostra as etapas de cada um, abre artefatos e o relatório, responde decisões pendentes e começa jobs novos num terminal do Orca.

Repositórios relacionados:

- [orca-software-factory](https://github.com/AndreLucasrs/orca-software-factory): a CLI `factory` que este painel conduz.
- [delivery-lens](https://github.com/AndreLucasrs/delivery-lens): gera o `report.html` que o painel abre.

[Abrir no Orca](https://orca.dev/plugins/andrelucasrs.software-factory?catalog=community)

## Começando

1. Instale **Software Factory** pelo catálogo de plugins do Orca (ou pelo link acima) e aprove.
2. Abra o painel (ícone de martelo na barra lateral direita). O cartão **Configuração** confere a CLI `factory`, o Node 24, a orquestração do Orca, o git e o `delivery-lens` opcional; **Instalar a factory** / **Instalar o delivery-lens** rodam `npm install -g github:AndreLucasrs/<repo>` num terminal do Orca. O Node não é instalado pelo painel (nodejs.org, fnm ou nvm).
3. Em **Como começar**, escolha um projeto e aperte **Rodar factory init**.
4. Revise `factory/checks.sh` e faça commit de `factory/` e `.gitignore`.
5. Aperte **+** (Novo job), escolha o tipo, cole o card e comece o job.

## Instalação

Requisitos:

- Orca 1.4.259 ou mais novo, com a orquestração ligada (Settings → Experimental) para a fábrica rodar.
- A CLI `factory` no PATH (`npm install -g github:AndreLucasrs/orca-software-factory`, Node 24), ou a configuração `factoryCommand` apontando para ela.

Instale pelo catálogo da comunidade do Orca, ou pelo repositório Git:

```sh
orca plugin install AndreLucasrs/orca-software-factory-plugin
```

O plugin roda código (um worker confiável que lê `job.json` e abre terminais), então a primeira execução para com `approval_required` e mostra o que seria concedido e o comando exato para rodar de novo com `--approve <fingerprint>`. De um clone local, `orca plugin install <caminho-do-clone>` funciona do mesmo jeito.

## O que ele faz

- **Lista de jobs**: para cada projeto git aberto no Orca que tem `factory/jobs/*/job.json`, os jobs com status, tipo, rodadas e última atualização, o mais novo primeiro. Atualiza a cada 4 s enquanto o painel está visível (só redesenha quando algum `job.json` muda).
- **Detalhe do job**: etapas (etapa, rodada, papel, agente, veredito, status, duração), motivo, branch/base/Run, PR, um botão por artefato (`intake.md`, `spec.md`, `round-N/*.md`, `decision.md`…) que abre no editor do Orca, e **Abrir relatório**, que abre `report.html` no navegador embutido do Orca. Enter ou duplo clique numa etapa abre o artefato dela.
- **Decisão pendente** (`escalated`): a pergunta de `job.pending` (ou dos gates do Orca, num `job.json` antigo), um botão por opção e um comentário opcional (`--info`).
- **Precisa de informação** (`needs_info`, `not_reproduced`): caixa de texto → `factory resume <job> --info "<texto>"`.
- **Falhou** (`failed`): **Tentar de novo** → `factory resume <job>` (recomeça da etapa que falhou).
- **Processo parou** (`running`, mas o processo dono do job morreu): o badge mostra "Processo parou" e **Retomar** roda `factory resume <job> --force`. O worker confere `job.process.pid` nesta máquina (`kill -0`), a mesma regra do campo `alive` de `factory list --json`; pid de outra máquina conta como vivo.
- **Novo job** (botão +): repo (os que têm `factory/checks.sh`), tipo (de `factory list --json`), o card e o **idioma dos artefatos**.

Toda ação que roda a fábrica mostra antes o comando exato e só manda para o terminal depois de **Rodar no terminal**. Depois de enviar um run/resume, os botões daquele job ficam desabilitados até o `updatedAt` do `job.json` mudar (ou um job novo aparecer no repo, no caso do run), ou até 30 s. Isso evita clique duplo e resume duplicado; a fábrica também tem um lock próprio.

## Idioma

O painel está em português (pt-BR), inglês, espanhol, alemão, francês, chinês simplificado e japonês. Por padrão segue o idioma da interface do Orca (`env.locale` da API de plugins); variantes regionais caem no idioma base (`pt-PT` → pt, `zh-TW` → zh) e um idioma sem tradução cai em inglês. A configuração `language` força um deles. Trocar a configuração redesenha o painel aberto na hora.

Datas relativas ("há 2 min.") usam `Intl.RelativeTimeFormat` e plurais usam `Intl.PluralRules` no idioma escolhido. Os textos ficam em [`src/locales/`](src/locales) (`en.ts` é a referência); `src/lib/i18n.test.ts` falha se algum idioma tiver chave a mais, a menos ou placeholder (`{n}`) diferente.

O seletor **Idioma dos artefatos** no novo job começa no idioma da interface. Com um idioma escolhido, o comando leva `factory run … --lang <código>` (os agentes escrevem os artefatos nele); com **Padrão da fábrica**, o `--lang` não vai. Mensagens de erro que vêm do worker continuam em português.

## Por que um terminal do Orca

`factory run` e `factory resume` precisam rodar num terminal do Orca: a Run da orquestração fica presa ao `ORCA_TERMINAL_HANDLE` de quem a criou. O worker chama `terminal.create` (API de plugins) no workspace do repo com o comando e depois `terminal.focus`, então a pessoa acompanha o terminal e o kanban de agentes. Se o repo não tiver workspace no Orca, cai para `orca terminal create --worktree path:<repo> --command … --focus`.

A linha enviada é `cd <repo> && [preparar &&] <comando da fábrica> run|resume …`. Card, resposta e texto são citados para bash/zsh numa linha só (aspas simples, ou `$'…'` quando há quebra de linha; `!` vira `\x21`). Card, info e resposta vão como `--card=<valor>`, `--info=<valor>` e `--answer=<valor>`: um valor que começa com `-` seria lido como outra opção pelo `parseArgs` da fábrica. Cards com mais de 4000 caracteres vão para um arquivo temporário (`--card=<arquivo>`); infos com mais de 4000 caracteres ou com quebra de linha vão como `--info-file <arquivo>`. Os arquivos ficam em `$TMPDIR/orca-software-factory-cards`, só com permissão do usuário.

## Configurações (Settings → Plugins → Software Factory)

| Chave | Padrão | Exemplo |
|---|---|---|
| `factoryCommand` | `factory` | `node /caminho/para/orca-software-factory/bin/factory.js` |
| `setupCommand` | vazio | `eval "$(fnm env)" && fnm use 24 >/dev/null` |
| `language` | `auto` | `auto` (o idioma do Orca), `pt`, `en`, `es`, `de`, `fr`, `zh`, `ja` |

`factory list --json` roda escondido (é só leitura) com `$SHELL -lc`. Se não responder, o painel lê os tipos das pastas de fábricas (a pasta embutida registrada em `job.json → factory.file` e `<repo>/factory/factories/`).

## APIs do Orca usadas

| Para quê | Como |
|---|---|
| Projetos e workspaces | `project.list`, `workspace.list` (`workspace:read`) |
| Abrir artefato no editor | `editor.open` + `workspace.open` (`workspace:write`); sem workspace, `orca file open` |
| Terminal para run/resume | `terminal.create`, `terminal.focus` (`terminal:send`, `workspace:write`) |
| Configurações | `orca.settings` (`settings:own`); `onDidChange` avisa o painel (evento `factory.config`) |
| Idioma do Orca | `env.locale` no painel |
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
orca plugin dev request . factory.config --data '{"language":"ja"}'                    # painel em japonês; volte com "auto"
orca plugin shot local.software-factory --width 380
```

`npx tsc -p .` precisa de `@types/node` (o worker usa `node:fs` e `node:child_process`); com ele, o projeto não tem erros de tipo.

## Licença

MIT
