import {
  CommitInfo,
  ContributorInfo,
  GitHubRepo,
  GitHubUser,
  LanguageMap,
  RateLimitInfo,
  RepoDeepData,
  TreeItem,
  UniversePayload,
} from '../types/github';
import { buildFallbackDeepData, SHOWCASE_UNIVERSES } from '../data/showcaseCache';
import { computeHealthReport, extractStackRadar } from '../utils/healthAnalyzer';
import { PUBLIC_GITHUB_PROXY_URL } from '../config';

const GITHUB_API_BASE = 'https://api.github.com';
const UNGH_API_BASE = 'https://ungh.cc';
const CACHE_TTL_MS = 30 * 60 * 1000; // 30 minutes
const TOKEN_STORAGE_KEY = 'repoverse_gh_token';
const RL_STORAGE_KEY = 'repoverse_gh_ratelimit';
const CACHE_PREFIX = 'repoverse_cache_v4:';

const viteEnv = (
  import.meta as { env?: { DEV?: boolean; VITE_GITHUB_PROXY_URL?: string } }
).env;
const GITHUB_PROXY_URL =
  (viteEnv?.VITE_GITHUB_PROXY_URL || '').trim() ||
  (viteEnv?.DEV ? '' : PUBLIC_GITHUB_PROXY_URL);

interface CacheEnvelope<T> {
  timestamp: number;
  data: T;
}

const memoryCache = new Map<string, CacheEnvelope<unknown>>();

function loadInitialRateLimit(): RateLimitInfo {
  const hasToken = Boolean(getStoredToken());
  if (hasToken) {
    return { limit: 5000, remaining: 5000, resetAt: 0, hasToken: true };
  }
  try {
    const raw = sessionStorage.getItem(RL_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as RateLimitInfo;
      if (parsed.resetAt && parsed.resetAt > Date.now()) {
        return { ...parsed, hasToken: false };
      }
    }
  } catch {
    // ignore
  }
  return { limit: 60, remaining: 60, resetAt: 0, hasToken: false };
}

let rateLimitState: RateLimitInfo = loadInitialRateLimit();

function persistRateLimit(next: RateLimitInfo): void {
  rateLimitState = next;
  try {
    sessionStorage.setItem(RL_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // ignore
  }
}

export function getStoredToken(): string {
  try {
    return sessionStorage.getItem(TOKEN_STORAGE_KEY) || '';
  } catch {
    return '';
  }
}

export function setStoredToken(token: string): void {
  const clean = token.trim();
  try {
    if (clean) {
      sessionStorage.setItem(TOKEN_STORAGE_KEY, clean);
    } else {
      sessionStorage.removeItem(TOKEN_STORAGE_KEY);
    }
  } catch {
    // ignore storage errors
  }
  persistRateLimit({
    limit: clean ? 5000 : 60,
    remaining: clean ? 5000 : 60,
    resetAt: 0,
    hasToken: Boolean(clean),
  });
}

export function getRateLimitInfo(): RateLimitInfo {
  return { ...rateLimitState, hasToken: Boolean(getStoredToken()) };
}

function getCached<T>(key: string): T | null {
  const mem = memoryCache.get(key);
  if (mem && Date.now() - mem.timestamp < CACHE_TTL_MS) {
    return mem.data as T;
  }
  for (const store of [localStorage, sessionStorage]) {
    try {
      const raw = store.getItem(CACHE_PREFIX + key);
      if (!raw) continue;
      const parsed = JSON.parse(raw) as CacheEnvelope<T>;
      if (Date.now() - parsed.timestamp < CACHE_TTL_MS) {
        memoryCache.set(key, parsed);
        return parsed.data;
      }
      store.removeItem(CACHE_PREFIX + key);
    } catch {
      // ignore parse/storage errors
    }
  }
  return null;
}

function setCached<T>(key: string, data: T): void {
  const env: CacheEnvelope<T> = { timestamp: Date.now(), data };
  memoryCache.set(key, env);
  const serialized = JSON.stringify(env);
  try {
    localStorage.setItem(CACHE_PREFIX + key, serialized);
  } catch {
    try {
      sessionStorage.setItem(CACHE_PREFIX + key, serialized);
    } catch {
      // storage quota exceeded: keep memoryCache only
    }
  }
}

export class GitHubRateLimitError extends Error {
  public resetAt: number;
  constructor(message: string, resetAt: number) {
    super(message);
    this.name = 'GitHubRateLimitError';
    this.resetAt = resetAt;
  }
}

function recordHeaders(res: Response, hasToken: boolean): void {
  const limitHeader = res.headers.get('X-RateLimit-Limit');
  const remHeader = res.headers.get('X-RateLimit-Remaining');
  const resetHeader = res.headers.get('X-RateLimit-Reset');

  if (limitHeader || remHeader) {
    persistRateLimit({
      limit: limitHeader ? Number(limitHeader) : rateLimitState.limit,
      remaining: remHeader ? Number(remHeader) : rateLimitState.remaining,
      resetAt: resetHeader ? Number(resetHeader) * 1000 : rateLimitState.resetAt,
      hasToken,
    });
  }
}

async function ghFetch<T>(path: string, accept = 'application/vnd.github+json'): Promise<T> {
  const token = getStoredToken();

  if (!token && rateLimitState.remaining <= 0 && rateLimitState.resetAt > Date.now()) {
    throw new GitHubRateLimitError(
      'GitHub API rate limit reached (60 req/hr unauthenticated).',
      rateLimitState.resetAt
    );
  }

  let res: Response | null = null;

  // Try Cloudflare edge proxy when unauthenticated in production
  if (!token && GITHUB_PROXY_URL) {
    try {
      const proxyRes = await fetch(`${GITHUB_PROXY_URL}?path=${encodeURIComponent(path)}`);
      if (proxyRes.status !== 403 && proxyRes.status !== 429 && proxyRes.status < 500) {
        res = proxyRes;
        recordHeaders(res, false);
      }
    } catch {
      // fallback to direct api.github.com below
    }
  }

  // Direct api.github.com (either with user PAT or visitor's own residential IP if proxy throttled)
  if (!res) {
    const headers: Record<string, string> = { Accept: accept };
    if (token) headers.Authorization = `Bearer ${token}`;
    res = await fetch(`${GITHUB_API_BASE}${path}`, { headers });
    recordHeaders(res, Boolean(token));
  }

  if (res.status === 403 || res.status === 429) {
    const remHeader = res.headers.get('X-RateLimit-Remaining');
    const remaining = remHeader ? Number(remHeader) : 0;
    if (remaining === 0 || res.status === 429) {
      persistRateLimit({
        ...rateLimitState,
        remaining: 0,
        resetAt: rateLimitState.resetAt || Date.now() + 30 * 60_000,
        hasToken: Boolean(token),
      });
      throw new GitHubRateLimitError(
        'GitHub API rate limit reached (60 req/hr unauthenticated).',
        rateLimitState.resetAt
      );
    }
  }

  if (res.status === 404) {
    throw new Error('GitHub user or repository not found (404).');
  }

  if (!res.ok) {
    throw new Error(`GitHub API ${res.status}: ${res.statusText}`);
  }

  return (await res.json()) as T;
}

const EXT_LANGUAGE_MAP: Record<string, string> = {
  ts: 'TypeScript',
  tsx: 'TypeScript',
  mts: 'TypeScript',
  cts: 'TypeScript',
  js: 'JavaScript',
  jsx: 'JavaScript',
  mjs: 'JavaScript',
  cjs: 'JavaScript',
  py: 'Python',
  rs: 'Rust',
  go: 'Go',
  c: 'C',
  h: 'C',
  cpp: 'C++',
  cc: 'C++',
  cxx: 'C++',
  hpp: 'C++',
  java: 'Java',
  rb: 'Ruby',
  cs: 'C#',
  php: 'PHP',
  swift: 'Swift',
  kt: 'Kotlin',
  css: 'CSS',
  scss: 'SCSS',
  html: 'HTML',
  vue: 'Vue',
  svelte: 'Svelte',
  sh: 'Shell',
  sql: 'SQL',
};

function inferLanguagesFromTree(tree: TreeItem[]): LanguageMap {
  const counts: LanguageMap = {};
  for (const item of tree) {
    if (item.type !== 'blob') continue;
    const ext = item.path.split('.').pop()?.toLowerCase() || '';
    const lang = EXT_LANGUAGE_MAP[ext];
    if (lang) {
      counts[lang] = (counts[lang] || 0) + Math.max(256, item.size || 512);
    }
  }
  return counts;
}

interface UnghUserResp {
  user?: {
    id: number;
    username: string;
    name?: string | null;
    twitter?: string | null;
    avatar?: string;
  };
}

interface UnghRepoRow {
  id: number;
  name: string;
  repo: string;
  description?: string | null;
  createdAt?: string;
  updatedAt?: string;
  pushedAt?: string;
  stars?: number;
  watchers?: number;
  forks?: number;
  defaultBranch?: string;
}

function mapUnghRepo(r: UnghRepoRow): GitHubRepo {
  const fullName = r.repo;
  const nowIso = new Date().toISOString();
  return {
    id: r.id,
    name: r.name,
    full_name: fullName,
    html_url: `https://github.com/${fullName}`,
    description: r.description ?? null,
    fork: false,
    archived: false,
    language: null,
    stargazers_count: r.stars ?? 0,
    forks_count: r.forks ?? 0,
    watchers_count: r.watchers ?? r.stars ?? 0,
    open_issues_count: 0,
    size: 512,
    default_branch: r.defaultBranch || 'main',
    topics: [],
    license: null,
    created_at: r.createdAt || nowIso,
    updated_at: r.updatedAt || nowIso,
    pushed_at: r.pushedAt || r.updatedAt || nowIso,
    homepage: null,
  };
}

async function fetchUniverseFromUngh(
  username: string,
  focusRepo?: string
): Promise<UniversePayload> {
  const [userRes, reposRes] = await Promise.all([
    fetch(`${UNGH_API_BASE}/users/${encodeURIComponent(username)}`),
    fetch(`${UNGH_API_BASE}/users/${encodeURIComponent(username)}/repos`),
  ]);

  if (!userRes.ok) {
    throw new Error(
      userRes.status === 404
        ? `GitHub user "${username}" not found.`
        : `Mirror lookup returned ${userRes.status}`
    );
  }

  const userJson = (await userRes.json()) as UnghUserResp;
  if (!userJson.user) {
    throw new Error(`GitHub user "${username}" not found.`);
  }

  const reposJson = reposRes.ok
    ? ((await reposRes.json()) as { repos?: UnghRepoRow[] })
    : { repos: [] };

  let repos: GitHubRepo[] = (reposJson.repos || []).map(mapUnghRepo);

  if (focusRepo) {
    const exists = repos.some((r) => r.full_name.toLowerCase() === focusRepo.toLowerCase());
    if (!exists) {
      try {
        const singleRes = await fetch(`${UNGH_API_BASE}/repos/${focusRepo}`);
        if (singleRes.ok) {
          const singleJson = (await singleRes.json()) as { repo?: UnghRepoRow };
          if (singleJson.repo) repos.unshift(mapUnghRepo(singleJson.repo));
        }
      } catch {
        // ignore
      }
    }
  }

  repos.sort((a, b) => {
    const isFocusedA = focusRepo && a.full_name.toLowerCase() === focusRepo.toLowerCase() ? 1e9 : 0;
    const isFocusedB = focusRepo && b.full_name.toLowerCase() === focusRepo.toLowerCase() ? 1e9 : 0;
    const scoreA = isFocusedA + a.stargazers_count * 2 + a.forks_count;
    const scoreB = isFocusedB + b.stargazers_count * 2 + b.forks_count;
    return scoreB - scoreA;
  });
  repos = repos.slice(0, 40);

  const user: GitHubUser = {
    login: userJson.user.username,
    name: userJson.user.name || userJson.user.username,
    avatar_url:
      userJson.user.avatar || `https://avatars.githubusercontent.com/u/${userJson.user.id}?v=4`,
    html_url: `https://github.com/${userJson.user.username}`,
    bio: null,
    company: null,
    location: null,
    blog: null,
    public_repos: repos.length,
    followers: 0,
    following: 0,
    created_at: '2016-01-01T00:00:00Z',
  };

  return {
    user,
    repos,
    source: 'live',
    focusRepo,
  };
}

async function fetchRepoDeepDataFromUngh(repo: GitHubRepo): Promise<RepoDeepData> {
  const branch = repo.default_branch || 'main';
  const [filesRes, contribRes] = await Promise.all([
    fetch(`${UNGH_API_BASE}/repos/${repo.full_name}/files/${encodeURIComponent(branch)}`),
    fetch(`${UNGH_API_BASE}/repos/${repo.full_name}/contributors`),
  ]);

  let tree: TreeItem[] = [];
  if (filesRes.ok) {
    const filesJson = (await filesRes.json()) as {
      files?: Array<{ path: string; mode?: string; sha?: string; size?: number }>;
    };
    const rawFiles = Array.isArray(filesJson.files) ? filesJson.files : [];
    tree = rawFiles.slice(0, 1500).map((f) => ({
      path: f.path,
      mode: f.mode,
      type: 'blob',
      sha: f.sha,
      size: f.size,
    }));
  }

  let contributors: ContributorInfo[] = [];
  if (contribRes.ok) {
    const contribJson = (await contribRes.json()) as {
      contributors?: Array<{ id: number; username: string; contributions: number }>;
    };
    contributors = (contribJson.contributors || []).slice(0, 10).map((c) => ({
      login: c.username,
      avatar_url: `https://avatars.githubusercontent.com/u/${c.id}?v=4`,
      html_url: `https://github.com/${c.username}`,
      contributions: c.contributions,
    }));
  }

  const manifestTargets = [
    'README.md',
    'readme.md',
    'README',
    'package.json',
    'requirements.txt',
    'pyproject.toml',
    'Cargo.toml',
    'go.mod',
  ];
  const availableTargets = manifestTargets.filter((target) =>
    tree.some((item) => item.path.toLowerCase() === target.toLowerCase())
  );
  const manifests: Record<string, string> = {};
  await Promise.all(
    availableTargets.slice(0, 4).map(async (target) => {
      const exactItem = tree.find((item) => item.path.toLowerCase() === target.toLowerCase());
      const pathToFetch = exactItem ? exactItem.path : target;
      try {
        const content = await fetchRawFileDirect(repo.full_name, pathToFetch, branch);
        if (content !== null) {
          const normKey = /^readme(\.md)?$/i.test(pathToFetch) ? 'README.md' : pathToFetch;
          manifests[normKey] = content;
        }
      } catch {
        // skip
      }
    })
  );

  const inferredLangs = inferLanguagesFromTree(tree);
  const languages: LanguageMap =
    Object.keys(inferredLangs).length > 0
      ? inferredLangs
      : repo.language
      ? { [repo.language]: 100 }
      : {};

  const health = computeHealthReport(repo, tree);
  const stack = extractStackRadar(repo, tree, manifests);

  return {
    languages,
    tree,
    truncated: tree.length >= 1500,
    commits: [],
    contributors,
    manifests,
    health,
    stack,
    source: 'live',
  };
}

export interface ParsedTarget {
  username: string;
  repoName?: string;
}

export function parseGitHubInput(raw: string): ParsedTarget | null {
  let clean = raw.trim();
  if (!clean) return null;

  clean = clean.replace(/^https?:\/\/(www\.)?github\.com\//i, '');
  clean = clean.replace(/^@/, '');
  clean = clean.replace(/\.git$/i, '');
  clean = clean.replace(/^\/+|\/+$/g, '');

  const parts = clean.split('/').filter(Boolean);
  if (parts.length === 0) return null;
  if (parts.length === 1) {
    return { username: parts[0] };
  }
  return { username: parts[0], repoName: parts[1] };
}

export async function fetchUniverse(
  rawInput: string,
  options?: { forceLive?: boolean }
): Promise<{ payload: UniversePayload; warning?: string }> {
  const parsed = parseGitHubInput(rawInput);
  if (!parsed) {
    throw new Error('Enter a valid GitHub @username or owner/repo.');
  }

  const lowerUser = parsed.username.toLowerCase();
  const focusRepo = parsed.repoName ? `${parsed.username}/${parsed.repoName}` : undefined;

  const cacheKey = `universe:${lowerUser}:${focusRepo?.toLowerCase() || ''}`;
  if (!options?.forceLive) {
    const cached = getCached<UniversePayload>(cacheKey);
    if (cached) {
      return { payload: { ...cached, source: 'cache' } };
    }
  }

  try {
    const [user, reposRaw] = await Promise.all([
      ghFetch<GitHubUser>(`/users/${encodeURIComponent(parsed.username)}`),
      ghFetch<GitHubRepo[]>(
        `/users/${encodeURIComponent(parsed.username)}/repos?per_page=100&sort=updated`
      ),
    ]);

    let repos = Array.isArray(reposRaw) ? [...reposRaw] : [];

    if (focusRepo) {
      const existingIdx = repos.findIndex(
        (r) => r.full_name.toLowerCase() === focusRepo.toLowerCase()
      );
      if (existingIdx === -1) {
        try {
          const directRepo = await ghFetch<GitHubRepo>(
            `/repos/${encodeURIComponent(parsed.username)}/${encodeURIComponent(parsed.repoName!)}`
          );
          repos.unshift(directRepo);
        } catch {
          // ignore if single repo lookup fails
        }
      }
    }

    repos.sort((a, b) => {
      const isFocusedA = focusRepo && a.full_name.toLowerCase() === focusRepo.toLowerCase() ? 1e9 : 0;
      const isFocusedB = focusRepo && b.full_name.toLowerCase() === focusRepo.toLowerCase() ? 1e9 : 0;
      const scoreA = isFocusedA + a.stargazers_count * 2 + a.forks_count + (a.archived ? -50 : 20);
      const scoreB = isFocusedB + b.stargazers_count * 2 + b.forks_count + (b.archived ? -50 : 20);
      return scoreB - scoreA;
    });
    repos = repos.slice(0, 40);

    const payload: UniversePayload = {
      user,
      repos,
      source: 'live',
      focusRepo,
    };

    setCached(cacheKey, payload);
    return { payload };
  } catch (err) {
    // Seamless public mirror fallback (ungh.cc) on rate limit or network block!
    try {
      const mirrorPayload = await fetchUniverseFromUngh(parsed.username, focusRepo);
      if (mirrorPayload.repos.length > 0) {
        setCached(cacheKey, mirrorPayload);
        return { payload: mirrorPayload };
      }
    } catch {
      // ignore mirror error and fall back to showcase cache or surface error
    }

    if (SHOWCASE_UNIVERSES[lowerUser]) {
      const showcase = SHOWCASE_UNIVERSES[lowerUser];
      return {
        payload: { ...showcase, focusRepo },
        warning:
          err instanceof GitHubRateLimitError
            ? 'GitHub rate limit reached — loaded instant offline showcase cache.'
            : 'GitHub API unreachable — loaded instant offline showcase cache.',
      };
    }

    if (err instanceof GitHubRateLimitError) {
      throw err;
    }
    throw new Error(
      err instanceof Error ? err.message : `Could not fetch GitHub profile "${parsed.username}".`
    );
  }
}

export async function fetchRepoDeepData(
  repo: GitHubRepo,
  seedMap?: Record<string, RepoDeepData>,
  allowSeedShortCircuit = false
): Promise<RepoDeepData> {
  const key = repo.full_name.toLowerCase();

  if (allowSeedShortCircuit && seedMap) {
    const matchKey = Object.keys(seedMap).find((k) => k.toLowerCase() === key);
    if (matchKey) {
      return seedMap[matchKey];
    }
  }

  const cacheKey = `deep:${key}:${repo.pushed_at}`;
  const cached = getCached<RepoDeepData>(cacheKey);
  if (cached) {
    return { ...cached, source: 'cache' };
  }

  try {
    const treeRes = await fetchTreeWithFallback(repo);
    const [languages, commitsRaw, contributorsRaw] = await Promise.all([
      ghFetch<LanguageMap>(`/repos/${repo.full_name}/languages`).catch(() => ({} as LanguageMap)),
      ghFetch<
        Array<{
          sha: string;
          html_url: string;
          commit: { message: string; author: { name: string; date: string } };
          author?: { login: string; avatar_url: string } | null;
        }>
      >(`/repos/${repo.full_name}/commits?per_page=10`).catch(() => []),
      ghFetch<ContributorInfo[]>(`/repos/${repo.full_name}/contributors?per_page=10`).catch(() => []),
    ]);

    const tree = treeRes.tree;

    const manifestTargets = [
      'README.md',
      'readme.md',
      'README',
      'package.json',
      'requirements.txt',
      'pyproject.toml',
      'Cargo.toml',
      'go.mod',
    ];
    const availableTargets = manifestTargets.filter((target) =>
      tree.some((item) => item.type === 'blob' && item.path.toLowerCase() === target.toLowerCase())
    );

    const manifests: Record<string, string> = {};
    await Promise.all(
      availableTargets.slice(0, 4).map(async (target) => {
        const exactItem = tree.find((item) => item.path.toLowerCase() === target.toLowerCase());
        const pathToFetch = exactItem ? exactItem.path : target;
        try {
          const content = await fetchFileContent(
            repo.full_name,
            pathToFetch,
            repo.default_branch || 'HEAD'
          );
          const normKey = /^readme(\.md)?$/i.test(pathToFetch) ? 'README.md' : pathToFetch;
          manifests[normKey] = content;
        } catch {
          // skip unreadable manifest
        }
      })
    );

    const commits: CommitInfo[] = (Array.isArray(commitsRaw) ? commitsRaw : []).map((c) => ({
      sha: c.sha.slice(0, 7),
      message: c.commit.message.split('\n')[0],
      authorName: c.commit.author?.name || 'Contributor',
      authorLogin: c.author?.login,
      authorAvatar: c.author?.avatar_url,
      date: c.commit.author?.date || repo.pushed_at,
      htmlUrl: c.html_url,
    }));

    const contributors: ContributorInfo[] = Array.isArray(contributorsRaw)
      ? contributorsRaw.slice(0, 10)
      : [];

    const health = computeHealthReport(repo, tree);
    const stack = extractStackRadar(repo, tree, manifests);
    const inferredLangs = inferLanguagesFromTree(tree);

    const deep: RepoDeepData = {
      languages:
        Object.keys(languages).length > 0
          ? languages
          : Object.keys(inferredLangs).length > 0
          ? inferredLangs
          : repo.language
          ? { [repo.language]: 100 }
          : {},
      tree,
      truncated: treeRes.truncated,
      commits,
      contributors,
      manifests,
      health,
      stack,
      source: 'live',
    };

    if (tree.length > 0) {
      setCached(cacheKey, deep);
    }
    return deep;
  } catch {
    // Seamless fallback to ungh.cc + raw.githubusercontent.com before offline seed fallback
    try {
      const mirrorDeep = await fetchRepoDeepDataFromUngh(repo);
      if (mirrorDeep.tree.length > 0) {
        setCached(cacheKey, mirrorDeep);
        return mirrorDeep;
      }
    } catch {
      // fall through to offline seed
    }

    if (seedMap) {
      const matchKey = Object.keys(seedMap).find((k) => k.toLowerCase() === key);
      if (matchKey) return seedMap[matchKey];
    }
    return buildFallbackDeepData(repo);
  }
}

async function fetchTreeWithFallback(repo: GitHubRepo): Promise<{ tree: TreeItem[]; truncated: boolean }> {
  try {
    const res = await ghFetch<{ tree: TreeItem[]; truncated?: boolean }>(
      `/repos/${repo.full_name}/git/trees/${encodeURIComponent(repo.default_branch || 'HEAD')}?recursive=1`
    );
    if (Array.isArray(res.tree) && res.tree.length > 0) {
      return {
        tree: res.tree.slice(0, 1500),
        truncated: Boolean(res.truncated) || res.tree.length > 1500,
      };
    }
  } catch (err) {
    if (err instanceof GitHubRateLimitError) throw err;
    // Fallback to flat root contents
  }

  try {
    const contents = await ghFetch<Array<{ path: string; type: string; size?: number; sha?: string }>>(
      `/repos/${repo.full_name}/contents`
    );
    if (Array.isArray(contents)) {
      return {
        tree: contents.map((item) => ({
          path: item.path,
          type: item.type === 'dir' ? 'tree' : 'blob',
          size: item.size,
          sha: item.sha,
        })),
        truncated: false,
      };
    }
  } catch (err) {
    if (err instanceof GitHubRateLimitError) throw err;
  }

  return { tree: [], truncated: false };
}

async function fetchRawFileDirect(
  fullName: string,
  path: string,
  branch = 'HEAD'
): Promise<string | null> {
  const encodedPath = path
    .split('/')
    .map((seg) => encodeURIComponent(seg))
    .join('/');
  const rawUrl = `https://raw.githubusercontent.com/${fullName}/${encodeURIComponent(branch)}/${encodedPath}`;
  const rawRes = await fetch(rawUrl);
  if (!rawRes.ok) return null;
  const txt = await rawRes.text();
  return txt.length > 300_000 ? `${txt.slice(0, 300_000)}\n\n// ... truncated at 300KB` : txt;
}

export async function fetchFileContent(
  fullName: string,
  path: string,
  branch = 'HEAD'
): Promise<string> {
  const cacheKey = `file:${fullName.toLowerCase()}:${branch}:${path}`;
  const cached = getCached<string>(cacheKey);
  if (cached !== null) return cached;

  try {
    const direct = await fetchRawFileDirect(fullName, path, branch);
    if (direct !== null) {
      setCached(cacheKey, direct);
      return direct;
    }
  } catch {
    // fallback to contents API below
  }

  const encodedPath = path
    .split('/')
    .map((seg) => encodeURIComponent(seg))
    .join('/');

  const res = await ghFetch<{
    content?: string;
    encoding?: string;
    download_url?: string;
    size?: number;
  }>(`/repos/${fullName}/contents/${encodedPath}`);

  if (res.content && res.encoding === 'base64') {
    const cleaned = res.content.replace(/\n/g, '');
    const binary = atob(cleaned);
    const bytes = Uint8Array.from(binary, (ch) => ch.charCodeAt(0));
    const decoded = new TextDecoder('utf-8', { fatal: false }).decode(bytes);
    setCached(cacheKey, decoded);
    return decoded;
  }

  if (res.download_url && (res.size || 0) < 300_000) {
    const rawRes = await fetch(res.download_url);
    if (rawRes.ok) {
      const txt = await rawRes.text();
      setCached(cacheKey, txt);
      return txt;
    }
  }

  return '// Binary or oversized file — open directly on GitHub.';
}
