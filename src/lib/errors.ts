// Worker errors travel as a key + params (src/protocol.ts → WorkerError) and the panel words them
// in its own language. A thrown error only carries `code` and `message` to the panel, so the
// message holds the encoded WorkerError. Pure: the worker encodes, the panel decodes and translates.
import type { WorkerError, WorkerErrorKey } from '../protocol'
import type { T } from './i18n'

export const ERROR_TAG = 'factory-error:'

export function encodeError(e: WorkerError): string {
  return `${ERROR_TAG}${JSON.stringify(e)}`
}

/** The WorkerError inside a thrown error's message, or null for any other message. */
export function decodeError(message: string): WorkerError | null {
  const at = message.indexOf(ERROR_TAG)
  if (at < 0) return null
  try {
    const e = JSON.parse(message.slice(at + ERROR_TAG.length)) as WorkerError
    return e && typeof e.key === 'string' ? e : null
  } catch {
    return null
  }
}

/** An Error whose code reaches the panel (invalid_params, action_failed...) and whose message is the encoded key. */
export function workerError(code: string, key: WorkerErrorKey, params?: Record<string, string>): Error & { code: string } {
  const e = new Error(encodeError(params ? { key, params } : { key })) as Error & { code: string }
  e.code = code
  return e
}

/** A WorkerError in the panel language; an unknown key (newer worker) shows the key and params. */
export function describeError(t: T, e: WorkerError): string {
  const text = (t.workerError as Record<string, string>)[e.key]
  if (text) return t.fmt(text, e.params ?? {})
  const extra = Object.values(e.params ?? {}).join(' · ')
  return extra ? `${e.key}: ${extra}` : e.key
}

/** What a failed plugin.request says, in the panel language when it came from this worker. */
export function errorText(t: T, err: unknown): string {
  const message = err instanceof Error ? err.message : String(err)
  const e = decodeError(message)
  return e ? describeError(t, e) : message
}
