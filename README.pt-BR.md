# Software Factory para o Orca

[English](README.md) | Português · [**Abrir no Orca**](https://orca.dev/plugins/andrelucasrs.software-factory?catalog=community) · [Começar](#começar) · [No painel](#no-painel) · [Configurações e detalhes](docs/development.md)

![Painel Software Factory](images/cover.jpg)

A [software factory](https://github.com/AndreLucasrs/shine-software-factory) na barra lateral do Orca: veja todos os jobs, responda as decisões e comece novos sem sair do Orca.

```mermaid
flowchart LR
    panel[Painel] -- mostra o comando --> term[Terminal do Orca]
    term --> factory[CLI factory]
    factory --> orca[Agentes do Orca<br/>um por etapa]
    factory -- job.json --> panel
```

## Começar

1. Instale pelo catálogo da comunidade (link acima).
2. Abra o painel (ícone de martelo). Ele confere a sua máquina e instala o que faltar.
3. Escolha um projeto, clique em **Rodar factory init** e faça commit de `factory/`.
4. Clique em **+**, cole um card e comece.

Precisa do Orca 1.4.259+ com a orquestração ligada (Settings → Experimental).

## No painel

| | |
|---|---|
| **Jobs** | status, etapas, agentes, vereditos, artefatos e o relatório visual |
| **Decisões** | aprovar, rejeitar, mais uma rodada ou mandar a informação que faltava |
| **Recuperação** | tentar de novo um job que falhou, retomar um cujo processo morreu |
| **Idiomas** | segue o Orca: pt, en, es, de, fr, zh, ja |

![Lista de jobs em inglês e japonês](images/screenshot-jobs.jpg)

Configurações e detalhes internos: [docs/development.md](docs/development.md). MIT.
