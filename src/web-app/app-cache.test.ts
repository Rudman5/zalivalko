import { afterEach, describe, expect, it, vi } from 'vitest';

import { cacheAppFiles, NO_APP_FILES, type AppCacheScope, type AppFiles } from './app-cache.ts';

const ORIGIN = 'https://zalivalko.netlify.app';
const SUPABASE = 'https://abc.supabase.co/rest/v1/plants?select=*';

/** The website as deployed: what the network answers for each path, while there is a signal. */
function website(files: Record<string, string>) {
  /** weak: a signal so weak that requests are sent but no answer comes back for a long time. */
  return { files, online: true, weak: false };
}

/** How long the weak signal takes to answer. */
const WEAK_ANSWER_MS = 60_000;

/** A service worker of one build, with the browser's caches and network faked. */
function worker(app: AppFiles, site: ReturnType<typeof website>, caches = new Map<string, Map<string, string>>()) {
  const listeners = new Map<string, (event: never) => void>();
  const fromNetwork = async (url: string) => {
    if (!site.online) throw new TypeError('Failed to fetch');
    if (site.weak) await new Promise((resolve) => setTimeout(resolve, WEAK_ANSWER_MS));
    const { origin, pathname } = new URL(url, ORIGIN);
    const body = origin === ORIGIN ? site.files[pathname] : 'supabase rows';
    return body === undefined ? new Response('not found', { status: 404 }) : new Response(body);
  };
  const scope: AppCacheScope = {
    addEventListener: (type: string, listener: (event: never) => void) => listeners.set(type, listener),
    origin: ORIGIN,
    fetch: (request) => fromNetwork(request.url),
    caches: {
      async open(name) {
        const cache = caches.get(name) ?? new Map<string, string>();
        caches.set(name, cache);
        return {
          async addAll(paths) {
            const responses = await Promise.all(paths.map(fromNetwork));
            if (responses.some((r) => !r.ok)) throw new TypeError('addAll: a file is missing');
            await Promise.all(responses.map(async (r, i) => cache.set(paths[i]!, await r.text())));
          },
          async match(path) {
            const body = cache.get(path);
            return body === undefined ? undefined : new Response(body);
          },
        };
      },
      keys: async () => [...caches.keys()],
      delete: async (name) => caches.delete(name),
    },
  };
  cacheAppFiles(scope, app);

  const lifecycle = async (type: 'install' | 'activate') => {
    const waits: Promise<unknown>[] = [];
    listeners.get(type)!({ waitUntil: (p: Promise<unknown>) => waits.push(p) } as never);
    await Promise.all(waits);
  };

  return {
    caches,
    install: () => lifecycle('install'),
    activate: () => lifecycle('activate'),
    /** What the page gets for a request: the worker's answer, or null if it left it to the browser. */
    async request(url: string, init: { mode?: RequestMode; method?: string } = {}): Promise<string | null> {
      let answer = null as Promise<Response> | null;
      const request = { url: new URL(url, ORIGIN).href, method: init.method ?? 'GET', mode: init.mode ?? 'cors' };
      listeners.get('fetch')!({ request, respondWith: (r: Promise<Response>) => (answer = r) } as never);
      return answer ? (await answer).text() : null;
    },
  };
}

const v1: AppFiles = { version: 'aaa111', paths: ['/', '/_expo/static/js/web/index-1.js', '/icons/icon-192.png'] };
const v1Site = { '/': 'page v1', '/_expo/static/js/web/index-1.js': 'app v1', '/icons/icon-192.png': 'icon' };
const v2: AppFiles = { version: 'bbb222', paths: ['/', '/_expo/static/js/web/index-2.js', '/icons/icon-192.png'] };
const v2Site = { '/': 'page v2', '/_expo/static/js/web/index-2.js': 'app v2', '/icons/icon-192.png': 'icon' };

describe('opening the app with no signal', () => {
  it('saves every file of the build when the worker installs', async () => {
    const sw = worker(v1, website(v1Site));
    await sw.install();
    expect(Object.fromEntries(sw.caches.get('zalivalko-app-aaa111')!)).toEqual(v1Site);
  });

  it('opens any address of the app from the saved page, and its files from the cache', async () => {
    const site = website(v1Site);
    const sw = worker(v1, site);
    await sw.install();
    await sw.activate();
    site.online = false;

    expect(await sw.request('/', { mode: 'navigate' })).toBe('page v1');
    expect(await sw.request('/plants/fern', { mode: 'navigate' })).toBe('page v1');
    expect(await sw.request('/_expo/static/js/web/index-1.js')).toBe('app v1');
  });

  it('opens pages from the network while there is a signal, so a new deploy shows at once', async () => {
    const site = website(v1Site);
    const sw = worker(v1, site);
    await sw.install();
    site.files = v2Site;

    expect(await sw.request('/', { mode: 'navigate' })).toBe('page v2');
    // The new page's files aren't this version's: the worker leaves them to the network.
    expect(await sw.request('/_expo/static/js/web/index-2.js')).toBeNull();
  });

  it('never answers or caches Supabase requests, nor anything but reading the app’s files', async () => {
    const sw = worker(v1, website(v1Site));
    await sw.install();

    expect(await sw.request(SUPABASE)).toBeNull();
    expect(await sw.request('/', { method: 'POST' })).toBeNull();
    expect(await sw.request('/not-an-app-file.json')).toBeNull();
    expect([...sw.caches.keys()]).toEqual(['zalivalko-app-aaa111']);
    expect([...sw.caches.get('zalivalko-app-aaa111')!.keys()]).toEqual(v1.paths);
  });
});

describe('opening the app on a weak signal', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('serves the saved page once the network has taken about 3 seconds', async () => {
    const site = website(v1Site);
    const sw = worker(v1, site);
    await sw.install();
    await sw.activate();
    site.files = v2Site;
    site.weak = true;
    vi.useFakeTimers();

    const page = sw.request('/plants/fern', { mode: 'navigate' });
    await vi.advanceTimersByTimeAsync(3_000);

    expect(await page).toBe('page v1');
  });

  it('serves the network’s page when it answers in time', async () => {
    const site = website(v1Site);
    const sw = worker(v1, site);
    await sw.install();
    site.files = v2Site;

    expect(await sw.request('/', { mode: 'navigate' })).toBe('page v2');
  });

  it('keeps waiting for the network when there is no saved page', async () => {
    const site = website(v1Site);
    const sw = worker(v1, site);
    site.weak = true;
    vi.useFakeTimers();

    const page = sw.request('/', { mode: 'navigate' });
    await vi.advanceTimersByTimeAsync(WEAK_ANSWER_MS);

    expect(await page).toBe('page v1');
  });
});

describe('a new deploy', () => {
  it('replaces the old version’s cache once the new worker takes over', async () => {
    const site = website(v1Site);
    const caches = new Map<string, Map<string, string>>([['someone-elses-cache', new Map()]]);
    const old = worker(v1, site, caches);
    await old.install();
    await old.activate();

    site.files = v2Site;
    const next = worker(v2, site, caches);
    await next.install();
    await next.activate();
    site.online = false;

    expect([...caches.keys()].sort()).toEqual(['someone-elses-cache', 'zalivalko-app-bbb222']);
    expect(await next.request('/', { mode: 'navigate' })).toBe('page v2');
    expect(await next.request('/_expo/static/js/web/index-2.js')).toBe('app v2');
  });

  it('fails to install when a file can’t be saved, so the old version keeps working', async () => {
    const site = website(v1Site);
    const old = worker(v1, site);
    await old.install();
    await old.activate();

    site.files = { '/': 'page v2' };
    const next = worker(v2, site, old.caches);
    await expect(next.install()).rejects.toThrow();
  });
});

describe('a development build', () => {
  it('caches nothing and leaves every request to the browser', async () => {
    const caches = new Map([['zalivalko-app-aaa111', new Map([['/', 'page v1']])]]);
    const sw = worker(NO_APP_FILES, website(v1Site), caches);
    await sw.install();
    await sw.activate();

    expect(caches.size).toBe(0);
    expect(await sw.request('/', { mode: 'navigate' })).toBeNull();
  });
});
