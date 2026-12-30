import { ProviderError } from './contracts'

export async function boundedBody(response: Response, limit: number): Promise<Buffer> {
  const size = response.headers.get('content-length')
  if (!response.body || (size && Number(size) > limit)) {
    void response.body?.cancel().catch(() => {})
    throw new ProviderError('invalid', 'Empty or oversized response')
  }
  const stream = response.body.getReader()
  let length = 0
  const chunks: Uint8Array[] = []
  for (;;) {
    const { value, done } = await stream.read()
    if (done) break
    length += value.byteLength
    if (length > limit) {
      void stream.cancel().catch(() => {})
      throw new ProviderError('invalid', 'Response exceeded its size limit')
    }
    chunks.push(value)
  }
  if (!length || (size && !response.headers.has('content-encoding') && length !== Number(size))) {
    throw new ProviderError('invalid', 'Empty or truncated response')
  }
  return Buffer.concat(chunks, length)
}
