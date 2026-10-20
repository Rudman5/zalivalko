// Reaching Pl@ntNet without ever letting its API key escape.
//
// Plain TypeScript with no imports, so the Edge Functions (Deno) and the integration tests
// (Node, against a fake Pl@ntNet) run the same code.
//
// Pl@ntNet takes the key in the query string (`api-key=…`). fetch's own errors and Pl@ntNet's
// error bodies can quote the request URL, so neither ever goes into an error or a log.
// https://my-api.plantnet.org/swagger.json

export type PlantNetConfig = {
  /** Pl@ntNet's address, https://my-api.plantnet.org unless faked. */
  url: string;
  apiKey: string;
};

/**
 * Pl@ntNet refused, failed or couldn't be reached (status 0). Safe to log: the request URL
 * carries the API key, so neither it nor anything Pl@ntNet or fetch said goes into this error.
 */
export class PlantNetError extends Error {
  constructor(readonly status: number, problem: string) {
    super(status === 0 ? `Pl@ntNet couldn't be reached: ${problem}` : `Pl@ntNet answered ${status}: ${problem}`);
    this.name = 'PlantNetError';
  }
}

/**
 * Calls Pl@ntNet at `path` with the key and `query`, and returns its JSON answer. Answers
 * with a status in `allowedStatuses` come back as `{ status }` without a body instead of
 * failing. Throws PlantNetError, and nothing else, for every failure.
 */
export async function callPlantNet(
  plantnet: PlantNetConfig,
  path: string,
  query: Record<string, string>,
  init: { method?: string; body?: FormData } = {},
  allowedStatuses: number[] = [],
): Promise<{ status: number; body: unknown }> {
  const url = new URL(path, plantnet.url);
  url.search = new URLSearchParams({ 'api-key': plantnet.apiKey, ...query }).toString();
  // Replaced, not wrapped: fetch's errors can quote the URL, key included.
  let response: Response;
  try {
    response = await fetch(url, init);
  } catch {
    throw new PlantNetError(0, 'network error');
  }
  if (allowedStatuses.includes(response.status)) {
    await response.body?.cancel().catch(() => {});
    return { status: response.status, body: null };
  }
  if (!response.ok) {
    await response.body?.cancel().catch(() => {});
    throw new PlantNetError(response.status, 'request failed');
  }
  try {
    return { status: response.status, body: await response.json() };
  } catch {
    throw new PlantNetError(response.status, 'unreadable answer');
  }
}

/** Only the strings in `value`, or none if it isn't a list. */
export function strings(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((v): v is string => typeof v === 'string') : [];
}
