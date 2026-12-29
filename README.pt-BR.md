# Software Factory para o Orca

[English](README.md) | Português · [**Abrir no Orca**](https://orca.dev/plugins/andrelucasrs.software-factory?catalog=community) · [Começar](#começar) · [Casos de uso](#casos-de-uso) · [No painel](#no-painel) · [Configurações e detalhes](docs/development.md)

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

## Casos de uso

**Todo dia.** Abra o painel: o cartão de setup diz o que falta e, embaixo, aparecem os jobs de cada projeto aberto.

![Cartão de setup e a lista de jobs de um projeto](images/use-jobs.pt-BR.png)

**Acompanhar um job.** Clique nele: etapas, agentes, vereditos e durações, os artefatos e **Abrir relatório**.

![Um job com duas rodadas: falta informação, ajustes pedidos e depois aprovado](images/use-job-detail.pt-BR.png)

**Responder uma decisão.** Quando o aprovador escala, a pergunta aparece com um botão por opção. O painel mostra o comando e roda num terminal do Orca.

```bash
factory resume <job> --answer=approve
```

![Uma decisão pendente com approve, reject e another-round](images/use-decision.pt-BR.png)

## No painel

| | |
|---|---|
| **Jobs** | status, etapas, agentes, vereditos, artefatos e o relatório visual |
| **Decisões** | aprovar, rejeitar, mais uma rodada ou mandar a informação que faltava |
| **Recuperação** | tentar de novo um job que falhou, retomar um cujo processo morreu |
| **Idiomas** | segue o Orca: pt, en, es, de, fr, zh, ja |

Configurações e detalhes internos: [docs/development.md](docs/development.md). MIT.
