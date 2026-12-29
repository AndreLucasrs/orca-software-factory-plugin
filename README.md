# Software Factory for Orca

English | [Português](README.pt-BR.md) · [**Open in Orca**](https://orca.dev/plugins/andrelucasrs.software-factory?catalog=community) · [Start](#start) · [In the panel](#in-the-panel) · [Settings and internals](docs/development.md)

![Software Factory panel](images/cover.jpg)

The [software factory](https://github.com/AndreLucasrs/shine-software-factory) in Orca's sidebar: see every job, answer its decisions and start new ones without leaving Orca.

```mermaid
flowchart LR
    panel[Panel] -- shows the command --> term[Orca terminal]
    term --> factory[factory CLI]
    factory --> orca[Orca agents<br/>one per step]
    factory -- job.json --> panel
```

## Start

1. Install it from the community catalog (link above).
2. Open the panel (hammer icon). It checks your setup and installs what's missing.
3. Pick a project, press **Run factory init**, commit `factory/`.
4. Press **+**, paste a card, start.

Needs Orca 1.4.259+ with orchestration on (Settings → Experimental).

## In the panel

| | |
|---|---|
| **Jobs** | status, stages, agents, verdicts, artifacts and the visual report |
| **Decisions** | approve, reject, another round, or send the missing info |
| **Recovery** | retry a failed job, resume one whose process died |
| **Languages** | follows Orca: pt, en, es, de, fr, zh, ja |

![Job list in English and Japanese](images/screenshot-jobs.jpg)

Settings and internals: [docs/development.md](docs/development.md). MIT.
