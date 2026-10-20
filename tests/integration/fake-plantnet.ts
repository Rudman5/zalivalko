import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';

/** A species as Pl@ntNet's `GET /v2/species` lists it (only the fields Zalivalko reads). */
export type PlantNetSpecies = {
  scientificNameWithoutAuthor: string;
  commonNames: string[];
};

/**
 * A stand-in for Pl@ntNet's species list endpoint, on a local port. It checks the API key,
 * pages like the real one (`page` starts at 1) and can be told to fail.
 */
export class FakePlantNet {
  static readonly apiKey = 'fake-plantnet-key';

  species: PlantNetSpecies[] = [];
  /** Answer this page with a 500. */
  failOnPage: number | null = null;
  /** The query strings of the requests received. */
  readonly requests: URLSearchParams[] = [];

  private constructor(private readonly server: Server) {}

  static async start(): Promise<FakePlantNet> {
    let fake: FakePlantNet;
    const server = createServer((req, res) => {
      const url = new URL(req.url ?? '/', 'http://localhost');
      fake.requests.push(url.searchParams);
      const reply = (status: number, body: unknown) => {
        res.writeHead(status, { 'content-type': 'application/json' });
        res.end(JSON.stringify(body));
      };
      if (req.method !== 'GET' || url.pathname !== '/v2/species') return reply(404, { message: 'Not Found' });
      if (url.searchParams.get('api-key') !== FakePlantNet.apiKey) {
        return reply(401, { statusCode: 401, error: 'Unauthorized', message: 'Invalid API key' });
      }
      const page = Number(url.searchParams.get('page') ?? '1');
      const pageSize = Number(url.searchParams.get('pageSize') ?? '100');
      // Echoes the request, key included, as a careless server might.
      if (page === fake.failOnPage) return reply(500, { message: `Internal Server Error on ${req.url}` });
      const start = (page - 1) * pageSize;
      reply(200, fake.species.slice(start, start + pageSize));
    });
    fake = new FakePlantNet(server);
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    return fake;
  }

  get url(): string {
    const { port } = this.server.address() as AddressInfo;
    return `http://127.0.0.1:${port}`;
  }

  stop(): Promise<void> {
    return new Promise((resolve, reject) => this.server.close((e) => (e ? reject(e) : resolve())));
  }
}
