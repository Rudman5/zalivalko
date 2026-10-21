import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';

/** A Species as Perenual knows it (only the fields Zalivalko reads). */
export type PerenualSpecies = {
  id: number;
  scientific_name: string[];
  /** Perenual's `watering_general_benchmark`; left out, the details have none. */
  watering_general_benchmark?: unknown;
};

/** A Wikipedia page summary (only the fields Zalivalko reads). */
export type WikipediaPage = {
  title: string;
  extract: string;
  type?: 'standard' | 'disambiguation' | 'no-extract';
};

type Handler = (url: URL, reply: (status: number, body: unknown) => void) => void;

/** A local HTTP server that records the requests it gets and can be told to fail. */
class FakeServer {
  /** Answer every request with this status, if set. */
  failWith: number | null = null;
  /** Requests received: path and query string. */
  readonly requests: URL[] = [];

  protected constructor(private readonly server: Server) {}

  protected static async listen<T extends FakeServer>(make: (server: Server) => T, handle: (fake: T) => Handler): Promise<T> {
    let fake: T;
    const server = createServer((req: IncomingMessage, res: ServerResponse) => {
      const url = new URL(req.url ?? '/', 'http://localhost');
      fake.requests.push(url);
      const reply = (status: number, body: unknown) => {
        res.writeHead(status, { 'content-type': 'application/json' });
        res.end(JSON.stringify(body));
      };
      // Echoes the request, key included, as a careless server might.
      if (fake.failWith !== null) return reply(fake.failWith, { message: `Failed on ${req.url}` });
      if (req.method !== 'GET') return reply(405, { message: 'Method Not Allowed' });
      handle(fake)(url, reply);
    });
    fake = make(server);
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    return fake;
  }

  get url(): string {
    const { port } = this.server.address() as AddressInfo;
    return `http://127.0.0.1:${port}`;
  }

  reset(): void {
    this.failWith = null;
    this.requests.length = 0;
  }

  stop(): Promise<void> {
    return new Promise((resolve, reject) => this.server.close((e) => (e ? reject(e) : resolve())));
  }
}

/**
 * A stand-in for Perenual's species search and details. It checks the API key, searches
 * scientific names by substring like the real one, and, like the free tier, keeps the
 * details of species after id 3000 for paying customers.
 */
export class FakePerenual extends FakeServer {
  static readonly apiKey = 'fake-perenual-key';

  species: PerenualSpecies[] = [];

  static start(): Promise<FakePerenual> {
    return FakeServer.listen(
      (server) => new FakePerenual(server),
      (fake) => (url, reply) => {
        if (url.searchParams.get('key') !== FakePerenual.apiKey) {
          return reply(401, { message: 'Invalid API key' });
        }
        if (url.pathname === '/api/v2/species-list') {
          const q = (url.searchParams.get('q') ?? '').toLowerCase();
          const data = fake.species
            .filter((s) => s.scientific_name.some((n) => n.toLowerCase().includes(q)))
            .map((s) =>
              s.id > 3000
                ? { id: s.id, scientific_name: upgrade, common_name: upgrade }
                : { id: s.id, scientific_name: s.scientific_name, common_name: 'Some plant' },
            );
          return reply(200, { data, to: data.length, per_page: 30, current_page: 1, last_page: 1, total: data.length });
        }
        const details = /^\/api\/v2\/species\/details\/(\d+)$/.exec(url.pathname);
        if (details) {
          const species = fake.species.find((s) => s.id === Number(details[1]));
          if (!species) return reply(404, { message: 'Not Found' });
          if (species.id > 3000) return reply(200, { id: species.id, watering_general_benchmark: upgrade });
          return reply(200, {
            id: species.id,
            scientific_name: species.scientific_name,
            watering: 'Average',
            watering_general_benchmark: species.watering_general_benchmark,
            description: "Perenual's own description, which Zalivalko doesn't use.",
          });
        }
        reply(404, { message: 'Not Found' });
      },
    );
  }

  override reset(): void {
    super.reset();
    this.species = [];
  }
}

const upgrade = "Upgrade Plans To Premium/Supreme - https://perenual.com/subscription-api-pricing. I'm sorry";

/** A stand-in for Wikipedia's page summary endpoint. Page titles are matched with _ for spaces. */
export class FakeWikipedia extends FakeServer {
  pages: WikipediaPage[] = [];

  static start(): Promise<FakeWikipedia> {
    return FakeServer.listen(
      (server) => new FakeWikipedia(server),
      (fake) => (url, reply) => {
        const summary = /^\/api\/rest_v1\/page\/summary\/(.+)$/.exec(url.pathname);
        const title = summary ? decodeURIComponent(summary[1]).replace(/_/g, ' ') : null;
        const page = fake.pages.find((p) => p.title.toLowerCase() === title?.toLowerCase());
        if (!page) {
          return reply(404, { type: 'https://mediawiki.org/wiki/HyperSwitch/errors/not_found', title: 'Not found.' });
        }
        reply(200, {
          type: page.type ?? 'standard',
          title: page.title,
          extract: page.extract,
          content_urls: { desktop: { page: `https://en.wikipedia.org/wiki/${page.title.replace(/ /g, '_')}` } },
        });
      },
    );
  }

  override reset(): void {
    super.reset();
    this.pages = [];
  }
}
