// Setup check: o que o worker conclui de cada execução e os comandos de instalação.
import { execFileSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { assert, test } from 'orca/testing'
import {
  checkDeliveryLens,
  checkFactory,
  checkGit,
  checkNode,
  checkOrchestration,
  installLine,
  isReady,
  isTool,
  nodeMajor,
  PACKAGES,
  setupScripts,
  type RunResult
} from './setup'

const ok = (stdout = ''): RunResult => ({ ok: true, code: 0, stdout, stderr: '' })
const bad = (code: number | null, stderr: string, stdout = ''): RunResult => ({ ok: false, code, stdout, stderr })

test('scripts: setup antes de cada um, factory --help com o comando configurado', () => {
  const s = setupScripts({ factoryCommand: 'node ~/f/bin/factory.js', setupCommand: 'eval "$(fnm env)" && fnm use 24 >/dev/null' })
  assert.equal(s.factory, 'eval "$(fnm env)" && fnm use 24 >/dev/null && node ~/f/bin/factory.js --help')
  assert.equal(s.node, 'eval "$(fnm env)" && fnm use 24 >/dev/null && node --version')
  assert.equal(s.deliveryLens, 'eval "$(fnm env)" && fnm use 24 >/dev/null && command -v delivery-lens')
  assert.equal(s.git, 'git --version')
  const d = setupScripts({ factoryCommand: '  ', setupCommand: ' ' })
  assert.equal(d.factory, 'factory --help')
  assert.equal(d.node, 'node --version')
})

test('factory: ok, faltando (127 / command not found) ou com erro', () => {
  assert.deepEqual(checkFactory(ok('Usage...')), { id: 'factory', state: 'ok', required: true })
  assert.equal(checkFactory(bad(127, 'zsh:1: command not found: factory')).state, 'missing')
  assert.equal(checkFactory(bad(1, 'Error: Cannot find module /x/bin/factory.js')).state, 'missing')
  const e = checkFactory(bad(1, 'SyntaxError: Unexpected token\n  at x\nTypeError: node:sqlite needs Node 24'))
  assert.equal(e.state, 'error')
  assert.equal(e.detail, 'TypeError: node:sqlite needs Node 24')
})

test('node: versão >= 24, antiga, ausente', () => {
  assert.equal(nodeMajor('v24.1.0\n'), 24)
  assert.equal(nodeMajor('v18.19.1'), 18)
  assert.equal(nodeMajor('nada'), null)
  assert.deepEqual(checkNode(ok('v24.11.0\n')), { id: 'node', state: 'ok', required: true, detail: 'v24.11.0' })
  assert.deepEqual(checkNode(ok('v25.0.0')).state, 'ok')
  assert.deepEqual(checkNode(ok('v20.11.0')), { id: 'node', state: 'old', required: true, detail: 'v20.11.0' })
  assert.equal(checkNode(bad(127, 'command not found: node')).state, 'missing')
  assert.equal(checkNode(ok('???')).state, 'error')
})

test('delivery-lens é opcional; git obrigatório', () => {
  assert.deepEqual(checkDeliveryLens(ok('/usr/local/bin/delivery-lens\n')), { id: 'deliveryLens', state: 'ok', required: false })
  assert.deepEqual(checkDeliveryLens(bad(1, '')), { id: 'deliveryLens', state: 'missing', required: false })
  assert.deepEqual(checkGit(ok('git version 2.47.1\n')), { id: 'git', state: 'ok', required: true, detail: '2.47.1' })
  assert.equal(checkGit(bad(127, 'not found')).state, 'missing')
})

test('orquestração: ok, desligada (Experimental) ou desconhecida', () => {
  assert.equal(checkOrchestration(ok('{"ok":true,"result":{"runs":[]}}')).state, 'ok')
  const off = checkOrchestration(bad(1, '', '{"ok":false,"error":{"code":"feature_disabled","message":"Orchestration is disabled. Enable it in Settings → Experimental."}}'))
  assert.equal(off.state, 'disabled')
  assert.match(off.detail!, /Experimental/)
  assert.equal(checkOrchestration(ok('{"ok":false,"error":{"code":"x","message":"orchestration not enabled"}}')).state, 'disabled')
  const unk = checkOrchestration(bad(1, 'Orca is not running (no runtime socket)'))
  assert.equal(unk.state, 'unknown')
  assert.equal(unk.detail, 'Orca is not running (no runtime socket)')
  assert.equal(checkOrchestration(bad(null, 'spawn orca ENOENT')).state, 'unknown')
})

test('isReady ignora o opcional', () => {
  const items = [checkFactory(ok()), checkNode(ok('v24.0.0')), checkOrchestration(ok('{"ok":true}')), checkGit(ok('git version 2')), checkDeliveryLens(bad(1, ''))]
  assert.equal(isReady(items), true)
  assert.equal(isReady([...items, checkGit(bad(127, ''))]), false)
})

test('install: npm install -g do pacote certo, depois do setup; o shell vê as palavras exatas', () => {
  assert.equal(installLine('factory', { setupCommand: '' }), "npm install -g 'github:AndreLucasrs/shine-software-factory#bb767520c3e8ae2f285c68a3f97fea323ff13ec2'")
  assert.equal(
    installLine('delivery-lens', { setupCommand: 'eval "$(fnm env)" && fnm use 24 >/dev/null' }),
    `eval "$(fnm env)" && fnm use 24 >/dev/null && npm install -g 'github:AndreLucasrs/delivery-lens#bfa5f7f89c45fc84416d350a77619131910ac737'`
  )
  assert.equal(isTool('factory'), true)
  assert.equal(isTool('delivery-lens'), true)
  assert.equal(isTool('rm -rf'), false)
  assert.equal(isTool('toString'), false)
  for (const sh of ['/bin/bash', '/bin/zsh'].filter((x) => existsSync(x))) {
    for (const tool of Object.keys(PACKAGES) as (keyof typeof PACKAGES)[]) {
      const line = installLine(tool, { setupCommand: '' }).replace(/^npm/, "printf '%s\\0'")
      const argv = execFileSync(sh, ['-c', line], { encoding: 'utf8' }).split('\0').slice(0, -1)
      assert.deepEqual(argv, ['install', '-g', PACKAGES[tool]])
    }
  }
})

test('install targets are pinned to full commit SHAs, never tags or branches', () => {
  for (const target of Object.values(PACKAGES)) assert.match(target, /^github:[\w.-]+\/[\w.-]+#[0-9a-f]{40}$/)
})
