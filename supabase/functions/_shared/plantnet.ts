// Reaching Pl@ntNet without ever letting its API key escape.
//
// Plain TypeScript with only relative imports, so the Edge Functions (Deno) and the integration
// tests (Node, against a fake Pl@ntNet) run the same code.
//
// Pl@ntNet takes the key in the query string (`api-key=…`), so it is reached only through
// fetchJson, which keeps the URL out of every error.
// https://my-api.plantnet.org/swagger.json

import { fetchJson, OutsideServiceError } from './outside-service.ts';

export { OutsideServiceError };

export type PlantNetConfig = {
  /** Pl@ntNet's address, https://my-api.plantnet.org unless faked. */
  url: string;
  apiKey: string;
};

/**
 * Calls Pl@ntNet at `path` with the key and `query`, and returns its JSON answer (null for a
 * 404 when `notFoundIsNull`). Throws OutsideServiceError, and nothing else, for every failure.
 */
export function callPlantNet(
  plantnet: PlantNetConfig,
  path: string,
  query: Record<string, string>,
  init: { method?: string; body?: FormData } = {},
  options: { notFoundIsNull?: boolean } = {},
): Promise<unknown> {
  const url = new URL(path, plantnet.url);
  url.search = new URLSearchParams({ 'api-key': plantnet.apiKey, ...query }).toString();
  return fetchJson('Pl@ntNet', url, init, options);
}

/** Only the strings in `value`, or none if it isn't a list. */
export function strings(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((v): v is string => typeof v === 'string') : [];
}
