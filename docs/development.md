# Development notes

[← README](../README.md) · [Panel behaviour](#panel-behaviour) · [Why an Orca terminal](#why-an-orca-terminal) · [Settings (Settings → Plugins → Software Factory)](#settings-settings--plugins--software-factory) · [Orca APIs used](#orca-apis-used) · [Development](#development) · [Languages](#languages)


## Panel behaviour

- **Job list**: for each git project open in Orca that has `factory/jobs/*/job.json`, its jobs with status, type, rounds and last update, newest first. Refreshes every 4 s while the panel is visible (and only redraws when a `job.json` changed).
- **Job detail**: stages (stage, round, role, agent, verdict, status, duration), reason, branch/base/Run, PR, one button per artifact (`intake.md`, `spec.md`, `round-N/*.md`, `decision.md`…) that opens it in Orca's editor, and **Open report**, which opens `report.html` in Orca's built-in browser. Enter or double-click on a stage opens its artifact.
- **Pending decision** (`escalated`): the question from `job.pending` (or from Orca's gates, for an older `job.json`), one button per option and an optional comment (`--info`).
- **Needs information** (`needs_info`, `not_reproduced`): a text box → `factory resume <job> --info "<text>"`.
- **Failed** (`failed`): **Try again** → `factory resume <job>` (restarts from the failed stage).
- **Process stopped** (`running`, but the process that owns the job died): the badge says "Process stopped" and **Resume** runs `factory resume <job> --force`. The worker decides it from `job.process`: a `heartbeatAt` (which the factory rewrites about every 30 s while the job runs) older than 120 s means stopped, on any machine; otherwise a pid on this machine is checked with `kill -0`. Without `heartbeatAt` (older factory CLI), a pid from another machine counts as alive. The heartbeat compares clocks, so the two machines need roughly synced time.
- **New job** (+ button): repo (those with `factory/checks.sh`), type (from `factory list --json`), the card and the **artifact language**.

Every action that runs the factory first shows the exact command, and only sends it to the terminal after **Run in terminal**. After a run/resume is sent, that job's buttons stay disabled until the `updatedAt` of its `job.json` changes (or a new job shows up in the repo, for a run), or for up to 30 s. This prevents double clicks and duplicate resumes; the factory also has its own lock.

## Why an Orca terminal

`factory run` and `factory resume` must run in an Orca terminal: the orchestration Run is tied to the `ORCA_TERMINAL_HANDLE` of whoever created it. The worker calls `terminal.create` (plugin API) in the repo's workspace with the command, then `terminal.focus`, so you can follow the terminal and the agent kanban. If the repo has no workspace in Orca, it falls back to `orca terminal create --worktree path:<repo> --command … --focus`.

The line sent is `cd <repo> && [setup &&] <factory command> run|resume …`. Card, answer and text are quoted for bash/zsh on a single line (single quotes, or `$'…'` when there are line breaks; `!` becomes `\x21`). Card, info and answer go as `--card=<value>`, `--info=<value>` and `--answer=<value>`: a value starting with `-` would otherwise be read as another option by the factory's `parseArgs`. Cards over 4000 characters go to a temp file (`--card=<file>`); infos over 4000 characters or with line breaks go as `--info-file <file>`. The files live in `$TMPDIR/orca-software-factory-cards`, readable only by the user.

## Settings (Settings → Plugins → Software Factory)

| Key | Default | Example |
|---|---|---|
| `factoryCommand` | `factory` | `node /path/to/shine-software-factory/bin/factory.js` |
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

## Languages

The panel is available in Portuguese (pt-BR), English, Spanish, German, French, Simplified Chinese and Japanese. By default it follows Orca's UI language (`env.locale` from the plugin API); regional variants map to the base language (`pt-PT` → pt, `zh-TW` → zh), and a language without a translation falls back to English. The `language` setting forces one of them. Changing the setting redraws an open panel right away.

Relative dates ("2 min ago") use `Intl.RelativeTimeFormat` and plurals use `Intl.PluralRules` in the chosen language. The strings live in [`src/locales/`](src/locales) (`en.ts` is the reference); `src/lib/i18n.test.ts` fails if a language has extra or missing keys, or different placeholders (`{n}`).

The **Artifact language** picker in the new-job form starts at the UI language. With a language picked, the command gets `factory run … --lang <code>` (agents write the artifacts in it); with **Factory default**, no `--lang` is passed.

Errors from the worker are also translated: the worker never sends text, only a key and its params (`WorkerError` in `src/protocol.ts`). A thrown error carries it in its message (`src/lib/errors.ts` encodes and decodes it), `factory.overview` returns `errors: WorkerError[]` and `factory.types` a `cliError`; the panel words them with the `workerError` table of each locale. Raw output from other tools (an npm or Orca CLI error, a failing `factory --help`) is shown as it came, inside a translated sentence.
