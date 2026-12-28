import { get } from 'node:https'

export type LocalAnswer = { readonly status: number; readonly body: Buffer }

const answerMs = 2000

/**
 * Asks one of the two League APIs. Both use a certificate that Windows does not trust, so the check is off here.
 * That is safe only because the address is fixed to this PC.
 * Gives null when there is no complete answer within 2 seconds.
 */
export const getLocal = (port: number, path: string, auth?: string): Promise<LocalAnswer | null> => new Promise(resolve => {
  const request = get({ host: '127.0.0.1', port, path, auth, rejectUnauthorized: false, signal: AbortSignal.timeout(answerMs) }, response => {
    const chunks: Buffer[] = []
    response.on('data', chunk => chunks.push(chunk))
    response.on('end', () => resolve({ status: response.statusCode ?? 0, body: Buffer.concat(chunks) }))
    response.on('error', () => resolve(null))
  })
  request.on('error', () => resolve(null))
})

export const parseJson = (body: Buffer): unknown => {
  try {
    return JSON.parse(body.toString('utf8'))
  } catch {
    return null
  }
}
