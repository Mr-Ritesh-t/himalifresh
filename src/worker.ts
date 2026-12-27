import openNextWorker, { BucketCachePurge } from '../.open-next/worker.js';
import { closeRequestPrisma } from './lib/prisma';

export { BucketCachePurge };

interface WorkerExecutionContext {
  waitUntil(promise: Promise<unknown>): void;
}

const TRACKING_PARAMS = [
  'srsltid',
  'fbclid',
  'gclid',
  'utm_source',
  'utm_medium',
  'utm_campaign',
  'utm_term',
  'utm_content',
];

const FILTER_PARAMS = ['q', 'minPrice', 'maxPrice', 'available', 'sort', 'category', '_rsc'];

function isCacheableCatalogPath(pathname: string): boolean {
  return (
    pathname === '/' ||
    pathname === '/shop' ||
    pathname.startsWith('/shop/') ||
    pathname.startsWith('/product/') ||
    pathname === '/about' ||
    pathname === '/sitemap.xml'
  );
}

function buildNormalizedCacheRequest(url: URL, stripTracking: boolean): Request {
  const cleanUrl = new URL(url.toString());
  if (stripTracking) {
    for (const p of TRACKING_PARAMS) {
      cleanUrl.searchParams.delete(p);
    }
  }
  return new Request(cleanUrl.toString(), { method: 'GET' });
}

function shouldCacheCatalogRequest(request: Request, url: URL): boolean {
  if (request.method !== 'GET') return false;
  if (url.hostname !== 'himalifresh.com') return false;
  if (!isCacheableCatalogPath(url.pathname)) return false;
  if (request.headers.get('rsc') === '1' || request.headers.has('next-router-state-tree')) return false;

  for (const param of FILTER_PARAMS) {
    if (url.searchParams.has(param)) return false;
  }

  const cookie = request.headers.get('cookie') || '';
  if (cookie.includes('himali_admin_token=') || cookie.includes('himali_user_token=')) {
    return false;
  }

  return true;
}

function shouldCacheImageRequest(request: Request, url: URL): boolean {
  return (
    request.method === 'GET' &&
    url.hostname === 'himalifresh.com' &&
    url.pathname.startsWith('/api/images/')
  );
}

function withHeader(response: Response, name: string, value: string): Response {
  const headers = new Headers(response.headers);
  headers.set(name, value);
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

const worker = {
  async fetch(request: Request, env: unknown, ctx: WorkerExecutionContext): Promise<Response> {
    const cacheStorage = typeof caches !== 'undefined' ? (caches as unknown as { default?: Cache }) : null;
    const edgeCache = cacheStorage?.default;

    if (!edgeCache) {
      try {
        return await openNextWorker.fetch(request, env, ctx);
      } finally {
        ctx.waitUntil(closeRequestPrisma(ctx));
      }
    }

    const url = new URL(request.url);
    const isCatalog = shouldCacheCatalogRequest(request, url);
    const isImage = !isCatalog && shouldCacheImageRequest(request, url);

    if (!isCatalog && !isImage) {
      try {
        return await openNextWorker.fetch(request, env, ctx);
      } finally {
        ctx.waitUntil(closeRequestPrisma(ctx));
      }
    }

    const cacheKey = buildNormalizedCacheRequest(url, isCatalog);

    try {
      const cached = await edgeCache.match(cacheKey);
      if (cached) {
        return withHeader(cached, 'X-Edge-Cache', 'HIT');
      }
    } catch {
      // Fall through to origin Worker on cache read error
    }

    let response: Response;
    try {
      response = await openNextWorker.fetch(request, env, ctx);
    } finally {
      ctx.waitUntil(closeRequestPrisma(ctx));
    }

    if (response.status === 200) {
      try {
        const contentType = response.headers.get('content-type') || '';
        if (isCatalog && contentType.includes('text/html')) {
          const html = await response.clone().text();
          if (html.includes('data-db-fallback="1"')) {
            return withHeader(response, 'X-Edge-Cache', 'BYPASS-FALLBACK');
          }
        }

        const headers = new Headers(response.headers);
        // Strip Set-Cookie before storing in shared edge cache
        headers.delete('set-cookie');
        if (isCatalog) {
          headers.set('Cache-Control', 'public, max-age=0, s-maxage=900, stale-while-revalidate=300');
        }
        headers.set('X-Edge-Cache', 'HIT');

        const toCache = new Response(response.clone().body, {
          status: response.status,
          statusText: response.statusText,
          headers,
        });
        ctx.waitUntil(edgeCache.put(cacheKey, toCache));
      } catch {
        // Ignore cache write errors
      }
    }

    return withHeader(response, 'X-Edge-Cache', 'MISS');
  },
};

export default worker;
