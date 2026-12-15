import { AiRepoAnalysis, GitHubRepo, RepoDeepData } from '../types/github';
import { PUBLIC_GEMINI_PROXY_URL } from '../config';

const GEMINI_CACHE_PREFIX = 'repoverse_gemini_v3:';
const memoryAiCache = new Map<string, AiRepoAnalysis>();
const viteEnv = (
  import.meta as { env?: { DEV?: boolean; VITE_GEMINI_API_URL?: string } }
).env;
const ANALYZE_ENDPOINT =
  (viteEnv?.VITE_GEMINI_API_URL || '').trim() ||
  (viteEnv?.DEV ? '/api/analyze' : PUBLIC_GEMINI_PROXY_URL);

let serverConfiguredCache: boolean | null = null;

/**
 * Checks whether the server-side proxy (/api/analyze) has GEMINI_API_KEY configured.
 * Zero API keys ever touch browser code or the Vite client bundle.
 */
export async function checkGeminiAvailable(force = false): Promise<boolean> {
  if (!force && serverConfiguredCache === true) return true;
  try {
    const res = await fetch(ANALYZE_ENDPOINT, { method: 'GET', cache: 'no-store' });
    if (!res.ok) {
      serverConfiguredCache = false;
      return false;
    }
    const contentType = res.headers.get('content-type') || '';
    if (!contentType.includes('application/json')) {
      serverConfiguredCache = false;
      return false;
    }
    const data = (await res.json()) as { configured?: boolean };
    serverConfiguredCache = Boolean(data.configured);
    return serverConfiguredCache;
  } catch {
    serverConfiguredCache = false;
    return false;
  }
}

export function getCachedAiAnalysis(fullName: string): AiRepoAnalysis | null {
  const key = fullName.toLowerCase();
  const mem = memoryAiCache.get(key);
  if (mem) return mem;
  try {
    const raw = sessionStorage.getItem(GEMINI_CACHE_PREFIX + key);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as AiRepoAnalysis;
    memoryAiCache.set(key, parsed);
    return parsed;
  } catch {
    return null;
  }
}

function saveAiAnalysisCache(fullName: string, data: AiRepoAnalysis): void {
  const key = fullName.toLowerCase();
  memoryAiCache.set(key, data);
  try {
    sessionStorage.setItem(GEMINI_CACHE_PREFIX + key, JSON.stringify(data));
  } catch {
    // ignore quota errors
  }
}

export async function analyzeRepoWithGemini(
  repo: GitHubRepo,
  deep: RepoDeepData,
  options?: { force?: boolean }
): Promise<AiRepoAnalysis> {
  if (!options?.force) {
    const cached = getCachedAiAnalysis(repo.full_name);
    if (cached) return cached;
  }

  const filePaths = deep.tree
    .filter((t) => t.type === 'blob')
    .map((t) => t.path)
    .slice(0, 260);

  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 32000);
  let res: Response;
  try {
    res = await fetch(ANALYZE_ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: controller.signal,
      body: JSON.stringify({
        fullName: repo.full_name,
        language: repo.language,
        description: repo.description,
        topics: repo.topics || [],
        stack: deep.stack.map((s) => s.name),
        totalTreeCount: deep.tree.length,
        filePaths,
        manifests: deep.manifests,
      }),
    });
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') {
      throw new Error('Gemini analysis timed out (32s). Please try again.');
    }
    throw err;
  } finally {
    window.clearTimeout(timer);
  }

  if (!res.ok) {
    const errJson = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(errJson.error || `AI analysis endpoint returned ${res.status}`);
  }

  const analysis = (await res.json()) as AiRepoAnalysis;
  saveAiAnalysisCache(repo.full_name, analysis);
  return analysis;
}

export async function askGeminiAboutRepo(
  repo: GitHubRepo,
  deep: RepoDeepData,
  question: string
): Promise<{ answer: string; model: string }> {
  const filePaths = deep.tree
    .filter((t) => t.type === 'blob')
    .map((t) => t.path)
    .slice(0, 260);

  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 32000);
  let res: Response;
  try {
    res = await fetch(ANALYZE_ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: controller.signal,
      body: JSON.stringify({
        action: 'qa',
        question,
        fullName: repo.full_name,
        language: repo.language,
        description: repo.description,
        topics: repo.topics || [],
        stack: deep.stack.map((s) => s.name),
        totalTreeCount: deep.tree.length,
        filePaths,
        manifests: deep.manifests,
      }),
    });
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') {
      throw new Error('Gemini request timed out (32s). Please try again.');
    }
    throw err;
  } finally {
    window.clearTimeout(timer);
  }

  if (!res.ok) {
    const errJson = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(errJson.error || `Gemini Q&A returned ${res.status}`);
  }

  return (await res.json()) as { answer: string; model: string };
}
