# Software Factory (Orca plugin)

English | [Português](README.pt-BR.md)

[Open in Orca](https://orca.dev/plugins/andrelucasrs.software-factory?catalog=community)

A panel in [Orca](https://github.com/stablyai/orca)'s right sidebar for [orca-software-factory](https://github.com/AndreLucasrs/orca-software-factory). It lists your factory jobs, shows each job's stages, opens the artifacts and the [delivery-lens](https://github.com/AndreLucasrs/delivery-lens) report, answers pending decisions and starts new jobs.

## Getting started

1. Install **Software Factory** from Orca's community catalog (or the link above) and approve it.
2. Open the panel (hammer icon). The setup card checks the `factory` CLI, Node 24, Orca orchestration, git and delivery-lens, and installs what's missing with one click. Node you install yourself (nodejs.org, fnm or nvm).
3. Under **How to start**, pick a project and press **Run factory init**.
4. Review `factory/checks.sh`, then commit `factory/` and `.gitignore`.
5. Press **+**, pick the type, paste the card and start the job.

Needs Orca 1.4.259 or newer, with orchestration on (Settings → Experimental).

## What you can do in the panel

- Follow each job: stages, agents, verdicts, durations, and a button per artifact.
- Open `report.html` in Orca's browser.
- Answer a pending decision (approve, reject, another round), add missing information, or retry a failed job.
- Resume a job whose process died.

Every action shows the exact `factory` command first and runs it in an Orca terminal, where you can follow it. The factory needs an Orca terminal because an orchestration Run belongs to the terminal that created it.

The panel follows Orca's language (pt, en, es, de, fr, zh, ja). The new-job form also picks the language agents write the artifacts in.

## Settings

| Key | Default | Use it for |
|---|---|---|
| `factoryCommand` | `factory` | a CLI that isn't on PATH, e.g. `node /path/to/orca-software-factory/bin/factory.js` |
| `setupCommand` | empty | something to run first, e.g. `eval "$(fnm env)" && fnm use 24 >/dev/null` |
| `language` | `auto` | forcing a panel language |

[docs/development.md](docs/development.md) covers how the panel behaves, the Orca APIs it uses, shell quoting and the dev commands.

## License

MIT
