# Software Factory (Orca plugin)

English | [Português](README.pt-BR.md)

A panel in [Orca](https://github.com/stablyai/orca)'s right sidebar for [orca-software-factory](https://github.com/AndreLucasrs/orca-software-factory): it lists the factory jobs of the open projects, shows each job's stages, opens artifacts and the report, answers pending decisions and starts new jobs in an Orca terminal.

Related repos:

- [orca-software-factory](https://github.com/AndreLucasrs/orca-software-factory): the `factory` CLI this panel drives.
- [delivery-lens](https://github.com/AndreLucasrs/delivery-lens): renders the `report.html` the panel opens.

[Open in Orca](https://orca.dev/plugins/andrelucasrs.software-factory?catalog=community)

## Getting started

1. Install **Software Factory** from Orca's plugin catalog (or the link above) and approve it.
2. Open the panel (hammer icon in the right sidebar). The **Setup** card checks the `factory` CLI, Node 24, Orca orchestration, git and the optional `delivery-lens`; **Install factory** / **Install delivery-lens** run `npm install -g github:AndreLucasrs/<repo>` in an Orca terminal. Node is not installed for you (nodejs.org, fnm or nvm).
3. In **How to start**, pick a project and press **Run factory init**.
4. Review `factory/checks.sh`, then commit `factory/` and `.gitignore`.
5. Press **+** (New job), pick the type, paste the card and start the job.

## Install

Requirements:

- Orca 1.4.259 or newer, with orchestration enabled (Settings → Experimental) so the factory can run.
- The `factory` CLI on your PATH (`npm install -g github:AndreLucasrs/orca-software-factory`, Node 24), or the `factoryCommand` setting pointing at it.

Install it from Orca's community catalog, or from the Git repository:

```sh
orca plugin install AndreLucasrs/orca-software-factory-plugin
```

The plugin runs code (a trusted worker that reads `job.json` and opens terminals), so the first run stops with `approval_required` and prints what it would be granted and the exact command to re-run with `--approve <fingerprint>`. From a local clone, `orca plugin install <path-to-clone>` works the same way.

## What it does

- **Job list**: for each git project open in Orca that has `factory/jobs/*/job.json`, its jobs with status, type, rounds and last update, newest first. Refreshes every 4 s while the panel is visible (and only redraws when a `job.json` changed).
- **Job detail**: stages (stage, round, role, agent, verdict, status, duration), reason, branch/base/Run, PR, one button per artifact (`intake.md`, `spec.md`, `round-N/*.md`, `decision.md`…) that opens it in Orca's editor, and **Open report**, which opens `report.html` in Orca's built-in browser. Enter or double-click on a stage opens its artifact.
- **Pending decision** (`escalated`): the question from `job.pending` (or from Orca's gates, for an older `job.json`), one button per option and an optional comment (`--info`).
- **Needs information** (`needs_info`, `not_reproduced`): a text box → `factory resume <job> --info "<text>"`.
- **Failed** (`failed`): **Try again** → `factory resume <job>` (restarts from the failed stage).
- **Process stopped** (`running`, but the process that owns the job died): the badge says "Process stopped" and **Resume** runs `factory resume <job> --force`. The worker checks `job.process.pid` on this machine (`kill -0`), the same rule as the `alive` field of `factory list --json`; a pid from another machine counts as alive.
- **New job** (+ button): repo (those with `factory/checks.sh`), type (from `factory list --json`), the card and the **artifact language**.

Every action that runs the factory first shows the exact command, and only sends it to the terminal after **Run in terminal**. After a run/resume is sent, that job's buttons stay disabled until the `updatedAt` of its `job.json` changes (or a new job shows up in the repo, for a run), or for up to 30 s. This prevents double clicks and duplicate resumes; the factory also has its own lock.

## Languages

The panel is available in Portuguese (pt-BR), English, Spanish, German, French, Simplified Chinese and Japanese. By default it follows Orca's UI language (`env.locale` from the plugin API); regional variants map to the base language (`pt-PT` → pt, `zh-TW` → zh), and a language without a translation falls back to English. The `language` setting forces one of them. Changing the setting redraws an open panel right away.

Relative dates ("2 min ago") use `Intl.RelativeTimeFormat` and plurals use `Intl.PluralRules` in the chosen language. The strings live in [`src/locales/`](src/locales) (`en.ts` is the reference); `src/lib/i18n.test.ts` fails if a language has extra or missing keys, or different placeholders (`{n}`).

The **Artifact language** picker in the new-job form starts at the UI language. With a language picked, the command gets `factory run … --lang <code>` (agents write the artifacts in it); with **Factory default**, no `--lang` is passed. Error messages that come from the worker stay in Portuguese.

## Why an Orca terminal

`factory run` and `factory resume` must run in an Orca terminal: the orchestration Run is tied to the `ORCA_TERMINAL_HANDLE` of whoever created it. The worker calls `terminal.create` (plugin API) in the repo's workspace with the command, then `terminal.focus`, so you can follow the terminal and the agent kanban. If the repo has no workspace in Orca, it falls back to `orca terminal create --worktree path:<repo> --command … --focus`.

The line sent is `cd <repo> && [setup &&] <factory command> run|resume …`. Card, answer and text are quoted for bash/zsh on a single line (single quotes, or `$'…'` when there are line breaks; `!` becomes `\x21`). Card, info and answer go as `--card=<value>`, `--info=<value>` and `--answer=<value>`: a value starting with `-` would otherwise be read as another option by the factory's `parseArgs`. Cards over 4000 characters go to a temp file (`--card=<file>`); infos over 4000 characters or with line breaks go as `--info-file <file>`. The files live in `$TMPDIR/orca-software-factory-cards`, readable only by the user.

## Settings (Settings → Plugins → Software Factory)

| Key | Default | Example |
|---|---|---|
| `factoryCommand` | `factory` | `node /path/to/orca-software-factory/bin/factory.js` |
| `setupCommand` | empty | `eval "$(fnm env)" && fnm use 24 >/dev/null` |
| `language` | `auto` | `auto` (Orca's language), `pt`, `en`, `es`, `de`, `fr`, `zh`, `ja` |

`factory list --json` runs in the background (it is read-only) through `$SHELL -lc`. If it does not answer, the panel reads the types from the factory folders (the built-in folder recorded in `job.json → factory.file` and `<repo>/factory/factories/`).

## Orca APIs used

| For | How |
|---|---|
| Projects and workspaces | `project.list`, `workspace.list` (`workspace:read`) |
| Opening an artifact in the editor | `editor.open` + `workspace.open` (`workspace:write`); without a workspace, `orca file open` |
| Terminal for run/resume | `terminal.create`, `terminal.focus` (`terminal:send`, `workspace:write`) |
| Settings | `orca.settings` (`settings:own`); `onDidChange` notifies the panel (`factory.config` event) |
| Orca's language | `env.locale` in the panel |
| Report in the built-in browser | **no plugin API**: the worker calls `orca browser tab create --url file://… --worktree path:<repo> --focus`; if that fails, it opens `report.html` in the editor |
| Reading `job.json` | `node:fs` in the worker (`trusted-worker`); there is no file API for plugins |

## Development

```sh
orca plugin test .       # job.json parsing, quoting in real bash/zsh, worker and panel against a fake host
orca plugin check .      # renders the panel with the worker on a fake host
orca plugin validate .
orca plugin dev load .   # needs --approve <fingerprint> (the command prints it)
orca plugin dev request . factory.overview
orca plugin dev request . factory.preview --data '{"kind":"resume","repo":"/path/to/repo","job":"<id>","answer":"approve"}'
orca plugin dev request . factory.show --data '{"repo":"/path/to/repo","id":"<id>"}'   # the open panel shows the job
orca plugin dev request . factory.config --data '{"language":"ja"}'                   # panel in Japanese; switch back with "auto"
orca plugin shot local.software-factory --width 380
```

`npx tsc -p .` needs `@types/node` (the worker uses `node:fs` and `node:child_process`); with it, the project has no type errors.

## License

MIT
