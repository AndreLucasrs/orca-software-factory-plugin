// Setup check of the panel: what the factory needs on this machine, and the commands that fix what
// is missing. Pure (no fs, no host): the worker runs the scripts and hands the results back here.
import type { Config, SetupItem, SetupState } from '../protocol'
import { shellQuote } from './command'

/** The factory CLI needs Node 24 (node:sqlite, parseArgs and friends). */
export const NODE_MIN = 24

/**
 * What `npm install -g` installs for each tool the panel can install. Pinned to full commit SHAs, not
 * tags (a tag can be moved): the Orca directory reviews exactly these commits. Bump them together
 * with a plugin release. shine-software-factory v0.4.3 and delivery-lens v0.3.4.
 */
export const PACKAGES = {
  factory: 'github:AndreLucasrs/shine-software-factory#21afea84a8d30dd1ecdcf74629098474e7623d0d',
  'delivery-lens': 'github:AndreLucasrs/delivery-lens#eaa68348b11bbb3ab798c9259dca97d09b03cd16'
} as const
export type Tool = keyof typeof PACKAGES

export const isTool = (v: unknown): v is Tool => typeof v === 'string' && Object.hasOwn(PACKAGES, v)

/** Result of one hidden shell run. code: exit code (null when it did not exit normally). */
export type RunResult = { ok: boolean; code: number | null; stdout: string; stderr: string }

const prefix = (cfg: Pick<Config, 'setupCommand'>) => {
  const setup = cfg.setupCommand.trim()
  return setup ? `${setup} && ` : ''
}

/**
 * The scripts the worker runs (each in `$SHELL -lc`), after the configured setup so they see the
 * same Node and PATH a terminal of the panel would.
 */
export function setupScripts(cfg: Pick<Config, 'factoryCommand' | 'setupCommand'>): Record<'factory' | 'node' | 'deliveryLens' | 'git', string> {
  const exe = cfg.factoryCommand.trim() || 'factory'
  const p = prefix(cfg)
  return {
    // `factory --help` exits 0 and prints nothing to stderr; there is no --version.
    factory: `${p}${exe} --help`,
    node: `${p}node --version`,
    // The factory looks delivery-lens up on PATH (which), so the panel does the same.
    deliveryLens: `${p}command -v delivery-lens`,
    git: 'git --version'
  }
}

const lastLine = (s: string) =>
  s
    .trim()
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean)
    .pop()
    ?.slice(0, 200) ?? ''

const notFound = (r: RunResult) => r.code === 127 || /command not found|not found:|No such file or directory|Cannot find module/i.test(r.stderr)

/** `v24.1.0` (or `24.1`) -> 24; anything else -> null. */
export function nodeMajor(stdout: string): number | null {
  const m = /v?(\d+)\.\d+/.exec(stdout.trim())
  return m ? Number(m[1]) : null
}

export function checkFactory(r: RunResult): SetupItem {
  if (r.ok) return { id: 'factory', state: 'ok', required: true }
  return { id: 'factory', state: notFound(r) ? 'missing' : 'error', required: true, detail: lastLine(r.stderr || r.stdout) }
}

export function checkNode(r: RunResult): SetupItem {
  if (!r.ok) return { id: 'node', state: 'missing', required: true, detail: lastLine(r.stderr) }
  const major = nodeMajor(r.stdout)
  const version = r.stdout.trim().slice(0, 40)
  if (major === null) return { id: 'node', state: 'error', required: true, detail: version }
  return { id: 'node', state: major >= NODE_MIN ? 'ok' : 'old', required: true, detail: version }
}

export function checkDeliveryLens(r: RunResult): SetupItem {
  return r.ok && r.stdout.trim()
    ? { id: 'deliveryLens', state: 'ok', required: false }
    : { id: 'deliveryLens', state: 'missing', required: false }
}

export function checkGit(r: RunResult): SetupItem {
  return r.ok
    ? { id: 'git', state: 'ok', required: true, detail: r.stdout.trim().replace(/^git version /, '').slice(0, 40) }
    : { id: 'git', state: 'missing', required: true }
}

/**
 * `orca orchestration run-list --json`: ok means the factory can create Runs. Older Orca builds keep
 * orchestration behind Settings → Experimental and refuse with an error that says so; any other
 * failure (CLI missing, Orca closed) is reported as unknown, with the error.
 */
export function checkOrchestration(r: RunResult): SetupItem {
  let ok = r.ok
  let message = ''
  try {
    const j = JSON.parse(r.stdout) as { ok?: boolean; error?: { code?: string; message?: string } }
    if (j && typeof j === 'object') {
      if (j.ok === false) ok = false
      message = [j.error?.code, j.error?.message].filter(Boolean).join(': ')
    }
  } catch {}
  if (ok) return { id: 'orchestration', state: 'ok', required: true }
  const text = `${message}\n${r.stderr}\n${r.stdout}`
  const state: SetupState = /experimental|disabled|not enabled|turned off|feature.?flag/i.test(text) ? 'disabled' : 'unknown'
  return { id: 'orchestration', state, required: true, detail: lastLine(message || r.stderr || r.stdout) }
}

/** Ready to run jobs: every required item is ok. */
export const isReady = (items: SetupItem[]) => items.every((i) => !i.required || i.state === 'ok')

/**
 * `[setup &&] npm install -g <package>`: the setup runs first so npm is the one of the Node the
 * factory will use (fnm/nvm). The package is a constant; it still goes through shellQuote.
 */
export function installLine(tool: Tool, cfg: Pick<Config, 'setupCommand'>): string {
  return `${prefix(cfg)}npm install -g ${shellQuote(PACKAGES[tool])}`
}
