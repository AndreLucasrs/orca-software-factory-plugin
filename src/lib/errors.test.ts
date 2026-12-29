// Erros do worker: chave + parâmetros na mensagem, traduzidos pelo painel.
import { assert, test } from 'orca/testing'
import { decodeError, describeError, encodeError, errorText, workerError } from './errors'
import { strings, TABLES } from './i18n'
import type { WorkerErrorKey } from '../protocol'

// Toda chave do protocolo tem texto em en (e o teste de i18n garante os outros idiomas).
const _all: Record<WorkerErrorKey, string> = TABLES.en.workerError
void _all

test('codifica e decodifica; mensagem qualquer não vira erro do worker', () => {
  const e = { key: 'jobNotFound' as const, params: { id: 'x' } }
  assert.deepEqual(decodeError(encodeError(e)), e)
  assert.deepEqual(decodeError(`Error: ${encodeError(e)}`), e)
  assert.equal(decodeError('boom'), null)
  assert.equal(decodeError('factory-error:{nope'), null)
  const thrown = workerError('action_failed', 'terminalFailed', { detail: 'x' })
  assert.equal(thrown.code, 'action_failed')
  assert.deepEqual(decodeError(thrown.message), { key: 'terminalFailed', params: { detail: 'x' } })
})

test('traduz em en e ja; chave desconhecida mostra a chave', () => {
  const err = workerError('invalid_params', 'badAnswer', { answer: 'rm', options: 'approve, reject' })
  assert.equal(errorText(strings('en'), err), '"rm" is not one of the decision options (approve, reject)')
  assert.equal(errorText(strings('ja'), err), '「rm」は判断の選択肢にありません（approve, reject）')
  assert.equal(errorText(strings('en'), new Error('plain')), 'plain')
  assert.equal(describeError(strings('de'), { key: 'novo' as WorkerErrorKey, params: { a: '1' } }), 'novo: 1')
  assert.equal(describeError(strings('en'), { key: 'listTimeout', params: { seconds: '20' } }), 'timed out after 20 s')
})
