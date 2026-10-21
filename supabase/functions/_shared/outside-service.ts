// Reaching an outside service (Pl@ntNet, Perenual, Wikipedia) without ever letting an API key
// escape.
//
// Plain TypeScript with no imports, so the Edge Functions (Deno) and the integration tests
// (Node, against fake services) run the same code.
//
// Pl@ntNet and Perenual take their keys in the query string. fetch's own errors and the
// services' error bodies can quote the request URL, so neither ever goes into an error or a log.

/** The services Zalivalko reaches, by the names their errors use. */
export type OutsideService = 'Pl@ntNet' | 'Perenual' | 'Wikipedia';

/**
 * A service refused, failed or couldn't be reached (status 0). Safe to log: the request URL may
 * carry an API key, so neither it nor anything the service or fetch said goes into this error.
 */
export class OutsideServiceError extends Error {
  constructor(readonly service: OutsideService, readonly status: number, problem: string) {
    super(status === 0 ? `${service} couldn't be reached: ${problem}` : `${service} answered ${status}: ${problem}`);
    this.name = 'OutsideServiceError';
  }
}

/**
 * Calls `service` at `url` and returns its JSON answer, or null when it answers 404 and
 * `notFoundIsNull` says that means "nothing". Throws OutsideServiceError, and nothing else, for
 * every failure.
 */
export async function fetchJson(
  service: OutsideService,
  url: URL,
  init: RequestInit = {},
  { notFoundIsNull = false }: { notFoundIsNull?: boolean } = {},
): Promise<unknown> {
  // Replaced, not wrapped: fetch's errors can quote the URL, key included.
  let response: Response;
  try {
    response = await fetch(url, init);
  } catch {
    throw new OutsideServiceError(service, 0, 'network error');
  }
  if (!response.ok) {
    await response.body?.cancel().catch(() => {});
    if (notFoundIsNull && response.status === 404) return null;
    throw new OutsideServiceError(service, response.status, 'request failed');
  }
  try {
    return await response.json();
  } catch {
    throw new OutsideServiceError(service, response.status, 'unreadable answer');
  }
}
