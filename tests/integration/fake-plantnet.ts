import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';

/** A species as Pl@ntNet's `GET /v2/species` lists it (only the fields Zalivalko reads). */
export type PlantNetSpecies = {
  scientificNameWithoutAuthor: string;
  commonNames: string[];
};

/** One candidate in Pl@ntNet's `POST /v2/identify/{project}` answer (the fields Zalivalko reads). */
export type PlantNetIdentifyResult = {
  score: number;
  species: PlantNetSpecies & { genus?: unknown; family?: unknown }; // glossary-ok: Pl@ntNet's botanical family
  images?: { url: { o: string; m: string; s: string }; author: string; license: string }[];
};

/** What the fake received for one identify request. */
export type IdentifyRequest = {
  project: string;
  query: URLSearchParams;
  images: { type: string; size: number }[];
  organs: string[];
};

/**
 * A stand-in for Pl@ntNet's species list and identify endpoints, on a local port. It checks
 * the API key, pages the species list like the real one (`page` starts at 1) and can be told
 * to fail.
 */
export class FakePlantNet {
  static readonly apiKey = 'fake-plantnet-key';

  species: PlantNetSpecies[] = [];
  /** Answer this page with a 500. */
  failOnPage: number | null = null;
  /** The query strings of the species list requests received. */
  readonly requests: URLSearchParams[] = [];

  /** Every candidate identify answers with, best first. Empty answers 404, as Pl@ntNet does. */
  identifyResults: PlantNetIdentifyResult[] = [];
  /** Answer identify requests with this status (and the request URL echoed in the body). */
  identifyFailsWith: number | null = null;
  readonly identifyRequests: IdentifyRequest[] = [];

  private constructor(private readonly server: Server) {}

  static async start(): Promise<FakePlantNet> {
    let fake: FakePlantNet;
    const server = createServer(async (req, res) => {
      const url = new URL(req.url ?? '/', 'http://localhost');
      const reply = (status: number, body: unknown) => {
        res.writeHead(status, { 'content-type': 'application/json' });
        res.end(JSON.stringify(body));
      };
      const keyIsRight = url.searchParams.get('api-key') === FakePlantNet.apiKey;
      const unauthorized = () => reply(401, { statusCode: 401, error: 'Unauthorized', message: 'Invalid API key' });

      const identify = url.pathname.match(/^\/v2\/identify\/([^/]+)$/);
      if (req.method === 'POST' && identify) {
        const chunks: Buffer[] = [];
        for await (const chunk of req) chunks.push(chunk as Buffer);
        const form = await new Response(Buffer.concat(chunks), {
          headers: { 'content-type': req.headers['content-type'] ?? '' },
        })
          .formData()
          .catch(() => new FormData());
        fake.identifyRequests.push({
          project: identify[1],
          query: url.searchParams,
          // Node's FormData holds Blobs (the project's types are React Native's).
          images: form
            .getAll('images')
            .map((i) => (typeof i === 'string' ? { type: 'text', size: i.length } : { type: (i as Blob).type, size: (i as Blob).size })),
          organs: form.getAll('organs').map(String),
        });
        if (!keyIsRight) return unauthorized();
        // Echoes the request, key included, as a careless server might.
        if (fake.identifyFailsWith) return reply(fake.identifyFailsWith, { message: `Failed on ${req.url}` });
        if (fake.identifyResults.length === 0) return reply(404, { statusCode: 404, error: 'Not Found', message: 'Species not found' });
        const wanted = Number(url.searchParams.get('nb-results') ?? fake.identifyResults.length);
        const results = fake.identifyResults.slice(0, wanted).map((r) =>
          url.searchParams.get('include-related-images') === 'true' ? r : { ...r, images: undefined },
        );
        return reply(200, {
          query: { project: identify[1], images: [], organs: [] },
          language: url.searchParams.get('lang') ?? 'en',
          preferedReferential: identify[1],
          bestMatch: fake.identifyResults[0].species.scientificNameWithoutAuthor,
          results,
          version: 'fake',
          remainingIdentificationRequests: 499,
        });
      }

      if (req.method !== 'GET' || url.pathname !== '/v2/species') return reply(404, { message: 'Not Found' });
      fake.requests.push(url.searchParams);
      if (!keyIsRight) return unauthorized();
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
