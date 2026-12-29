# Software Factory for Orca

English | [Português](README.pt-BR.md) · [**Open in Orca**](https://orca.dev/plugins/andrelucasrs.software-factory?catalog=community) · [Start](#start) · [Use cases](#use-cases) · [In the panel](#in-the-panel) · [Settings and internals](docs/development.md)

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

## Use cases

**Every morning.** Open the panel: the setup card says what is missing, and below it every job of every open project.

![Setup card and the job list of a project](images/use-jobs.png)

**Follow a job.** Click it: stages, agents, verdicts and durations, the artifacts and **Open report**.

![A job with two rounds: needs info, changes requested, then approved](images/use-job-detail.png)

**Answer a decision.** When the approver escalates, the question shows up with one button per option. The panel shows the command and runs it in an Orca terminal.

```bash
factory resume <job> --answer=approve
```

![A pending decision with approve, reject and another-round](images/use-decision.png)

## In the panel

| | |
|---|---|
| **Jobs** | status, stages, agents, verdicts, artifacts and the visual report |
| **Decisions** | approve, reject, another round, or send the missing info |
| **Recovery** | retry a failed job, resume one whose process died |
| **Languages** | follows Orca: pt, en, es, de, fr, zh, ja |

Settings and internals: [docs/development.md](docs/development.md). MIT.
