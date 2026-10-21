// Reading a request body without letting a sender make the function hold more than it wants.
// A chunked body has no Content-Length, so the limit is enforced while reading.
//
// Plain TypeScript with no imports, so Edge Functions (Deno) and the integration tests (Node)
// run the same code.

/**
 * All of `body`, or null if it is longer than `limit` bytes or can't be read. Stops reading
 * and cancels the body as soon as it passes the limit.
 */
export async function readAtMost(
  body: ReadableStream<Uint8Array> | null,
  limit: number,
): Promise<ArrayBuffer | null> {
  if (!body) return new ArrayBuffer(0);
  const reader = body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > limit) {
        await reader.cancel().catch(() => {});
        return null;
      }
      chunks.push(value);
    }
  } catch {
    return null;
  }
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return bytes.buffer;
}

/**
 * `body` parsed as JSON, or null if it is empty, longer than `limit` bytes, unreadable or not
 * JSON.
 */
export async function readJson(body: ReadableStream<Uint8Array> | null, limit: number): Promise<unknown> {
  const bytes = await readAtMost(body, limit);
  if (!bytes || bytes.byteLength === 0) return null;
  try {
    return JSON.parse(new TextDecoder().decode(bytes));
  } catch {
    return null;
  }
}
