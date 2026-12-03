// How the website's service worker keeps the app's own files, so the Home Screen app opens with
// no signal, and how a new deploy replaces them. Each build gives the worker its files and a
// version made from their contents (scripts/build-service-worker.mjs), so every deploy changes
// the worker and the browser installs it. Bundled into the worker, so it imports nothing.
//
// - Install: saves every file of this version in its own cache.
// - Activate: deletes the caches of every other version.
// - Opening a page: asks the network first, so a new deploy is used as soon as it's reachable;
//   with no signal, or none within PAGE_TIMEOUT_MS on a weak one, serves the cached app page,
//   and Expo Router picks the screen.
// - The app's other files: from this version's cache.
// - Anything else, Supabase above all, goes to the network untouched and is never cached.

/** The app's files in one build: the paths to cache and a version that changes with them. */
export type AppFiles = { version: string; paths: string[] };

/** No files: a development build, where the worker caches nothing. */
export const NO_APP_FILES: AppFiles = { version: 'dev', paths: [] };

const CACHE_PREFIX = 'zalivalko-app-';

/** The page every address of the app is served from (Netlify sends `/*` to it too). */
const APP_PAGE = '/';

/**
 * How long opening a page waits for the network before serving the cached app instead, so a
 * weak signal on the balcony doesn't leave the Home Screen app blank.
 */
export const PAGE_TIMEOUT_MS = 3_000;

type ExtendableEvent = { waitUntil(promise: Promise<unknown>): void };
type FetchEvent = { request: Request; respondWith(response: Promise<Response>): void };

/** What caching needs from the service worker's global scope (`self`). */
export type AppCacheScope = {
  addEventListener(type: 'install' | 'activate', listener: (event: ExtendableEvent) => void): void;
  addEventListener(type: 'fetch', listener: (event: FetchEvent) => void): void;
  origin: string;
  fetch(request: Request): Promise<Response>;
  caches: {
    open(name: string): Promise<{
      addAll(paths: string[]): Promise<void>;
      match(path: string): Promise<Response | undefined>;
    }>;
    keys(): Promise<string[]>;
    delete(name: string): Promise<boolean>;
  };
};

/** Makes the worker keep `app`'s files and serve them when offline. */
export function cacheAppFiles(scope: AppCacheScope, app: AppFiles): void {
  const cacheName = CACHE_PREFIX + app.version;
  const paths = new Set(app.paths);
  const cached = async (path: string) => (await scope.caches.open(cacheName)).match(path);

  scope.addEventListener('install', (event) => {
    // If saving fails, so does the install, and the previous version keeps working.
    if (paths.size > 0) event.waitUntil(scope.caches.open(cacheName).then((cache) => cache.addAll(app.paths)));
  });

  scope.addEventListener('activate', (event) => {
    event.waitUntil(
      scope.caches.keys().then((names) =>
        Promise.all(
          names.filter((name) => name.startsWith(CACHE_PREFIX) && name !== cacheName).map((name) => scope.caches.delete(name)),
        ),
      ),
    );
  });

  scope.addEventListener('fetch', (event) => {
    const { request } = event;
    if (paths.size === 0 || request.method !== 'GET') return;
    const url = new URL(request.url);
    if (url.origin !== scope.origin) return;

    if (request.mode === 'navigate') {
      event.respondWith(networkFirst(scope.fetch(request), () => cached(APP_PAGE)));
    } else if (paths.has(url.pathname)) {
      event.respondWith(cached(url.pathname).then((file) => file ?? scope.fetch(request)));
    }
  });
}

/**
 * The network's answer, unless it fails or takes longer than PAGE_TIMEOUT_MS: then the cached
 * page, if there is one. Without one, it waits on for the network.
 */
async function networkFirst(
  network: Promise<Response>,
  cachedPage: () => Promise<Response | undefined>,
): Promise<Response> {
  // Answered from the cache, a late failure from the network is of no interest.
  network.catch(() => {});
  let timer: ReturnType<typeof setTimeout> | undefined;
  const slow = new Promise<'slow'>((resolve) => (timer = setTimeout(() => resolve('slow'), PAGE_TIMEOUT_MS)));
  try {
    const first = await Promise.race([network, slow]);
    if (first !== 'slow') return first;
    return (await cachedPage()) ?? (await network);
  } catch (error) {
    const page = await cachedPage();
    if (page) return page;
    throw error;
  } finally {
    clearTimeout(timer);
  }
}
