import {
  AnalyzeRepoRequest,
  runGeminiRepoAnalysis,
  runGeminiRepoQuestion,
} from '../server/geminiAnalyze';

interface Env {
  GEMINI_API_KEY?: string;
  GITHUB_TOKEN?: string;
  ASSETS?: { fetch(request: Request): Promise<Response> };
}

const CORS_HEADERS: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
  'Access-Control-Expose-Headers':
    'X-RateLimit-Limit, X-RateLimit-Remaining, X-RateLimit-Reset',
};

function jsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json',
      ...CORS_HEADERS,
    },
  });
}

function isAllowedGitHubPath(path: string): boolean {
  return /^\/(users|repos)\/[A-Za-z0-9_.\-%/]+(\?[A-Za-z0-9_=&%.+\-]*)?$/.test(path);
}

async function handleGitHubProxy(request: Request, url: URL, env: Env): Promise<Response> {
  if (request.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: CORS_HEADERS });
  }
  if (request.method !== 'GET') {
    return jsonResponse({ error: 'Method not allowed' }, 405);
  }

  const ghPath = (url.searchParams.get('path') || '').trim();
  if (!ghPath || !isAllowedGitHubPath(ghPath)) {
    return jsonResponse({ error: 'Invalid GitHub API path' }, 400);
  }

  // Check Cloudflare Edge Cache first (20-minute TTL across all hackathon visitors)
  const cacheStorage = caches as unknown as { default?: Cache };
  const edgeCache = cacheStorage.default;
  const cacheKey = new Request(`https://gh-cache.repoverse.internal${ghPath}`, { method: 'GET' });
  if (edgeCache) {
    try {
      const hit = await edgeCache.match(cacheKey);
      if (hit) {
        const respHeaders = new Headers(hit.headers);
        Object.entries(CORS_HEADERS).forEach(([k, v]) => respHeaders.set(k, v));
        return new Response(hit.body, { status: hit.status, headers: respHeaders });
      }
    } catch {
      // ignore cache lookup failures
    }
  }

  const ghHeaders: Record<string, string> = {
    Accept: 'application/vnd.github+json',
    'User-Agent': 'RepoVerse-3D-Cloudflare-Proxy/1.0',
  };
  const ghToken = (env.GITHUB_TOKEN || '').trim();
  if (ghToken) {
    ghHeaders.Authorization = `Bearer ${ghToken}`;
  }

  const upstream = await fetch(`https://api.github.com${ghPath}`, { headers: ghHeaders });
  const body = await upstream.arrayBuffer();

  const outHeaders = new Headers();
  outHeaders.set('Content-Type', upstream.headers.get('Content-Type') || 'application/json; charset=utf-8');
  Object.entries(CORS_HEADERS).forEach(([k, v]) => outHeaders.set(k, v));
  ['X-RateLimit-Limit', 'X-RateLimit-Remaining', 'X-RateLimit-Reset'].forEach((h) => {
    const val = upstream.headers.get(h);
    if (val !== null) outHeaders.set(h, val);
  });

  if (upstream.status === 200) {
    outHeaders.set('Cache-Control', 'public, max-age=1200');
    if (edgeCache) {
      try {
        await edgeCache.put(
          cacheKey,
          new Response(body.slice(0), { status: 200, headers: outHeaders })
        );
      } catch {
        // ignore cache write failures
      }
    }
  }

  return new Response(body, { status: upstream.status, headers: outHeaders });
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);

    if (url.pathname === '/api/github') {
      return handleGitHubProxy(request, url, env);
    }

    if (url.pathname === '/api/analyze') {
      if (request.method === 'OPTIONS') {
        return new Response(null, { status: 204, headers: CORS_HEADERS });
      }

      const apiKey = (env.GEMINI_API_KEY || '').trim();

      if (request.method === 'GET') {
        return jsonResponse({ configured: Boolean(apiKey) }, 200);
      }

      if (request.method !== 'POST') {
        return jsonResponse({ error: 'Method not allowed' }, 405);
      }

      if (!apiKey) {
        return jsonResponse(
          { error: 'GEMINI_API_KEY secret is not configured in Cloudflare Workers.' },
          503
        );
      }

      try {
        const body = (await request.json()) as AnalyzeRepoRequest;
        if (!body || !body.fullName) {
          return jsonResponse({ error: 'Missing repository payload.' }, 400);
        }
        if (body.action === 'qa') {
          const qa = await runGeminiRepoQuestion(apiKey, body);
          return jsonResponse(qa, 200);
        }
        const analysis = await runGeminiRepoAnalysis(apiKey, body);
        return jsonResponse(analysis, 200);
      } catch (err) {
        return jsonResponse(
          { error: err instanceof Error ? err.message : 'Gemini proxy error' },
          500
        );
      }
    }

    if (env.ASSETS) {
      return env.ASSETS.fetch(request);
    }

    return jsonResponse({ service: 'repoverse-proxy', status: 'ok' }, 200);
  },
};
