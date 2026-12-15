export type ViewMode = 'city' | 'galaxy';

export type ThemeId = 'obsidian' | 'blueprint' | 'paper' | 'matrix';

export interface GitHubUser {
  login: string;
  name: string | null;
  avatar_url: string;
  html_url: string;
  bio: string | null;
  company: string | null;
  location: string | null;
  blog: string | null;
  public_repos: number;
  followers: number;
  following: number;
  created_at: string;
}

export interface GitHubRepo {
  id: number;
  name: string;
  full_name: string;
  html_url: string;
  description: string | null;
  fork: boolean;
  archived: boolean;
  language: string | null;
  stargazers_count: number;
  forks_count: number;
  watchers_count: number;
  open_issues_count: number;
  size: number; // KB
  default_branch: string;
  topics: string[];
  license: {
    key: string;
    name: string;
    spdx_id: string | null;
  } | null;
  created_at: string;
  updated_at: string;
  pushed_at: string;
  homepage: string | null;
}

export type LanguageMap = Record<string, number>;

export interface TreeItem {
  path: string;
  mode?: string;
  type: 'blob' | 'tree';
  sha?: string;
  size?: number;
}

export interface CommitInfo {
  sha: string;
  message: string;
  authorName: string;
  authorLogin?: string;
  authorAvatar?: string;
  date: string;
  htmlUrl: string;
}

export interface ContributorInfo {
  login: string;
  avatar_url: string;
  html_url: string;
  contributions: number;
}

export interface HealthCheckItem {
  id: string;
  label: string;
  passed: boolean;
  points: number;
  maxPoints: number;
  detail: string;
}

export type HealthGrade = 'A+' | 'A' | 'B+' | 'B' | 'C' | 'D' | 'F';

export interface HealthReport {
  score: number;
  grade: HealthGrade;
  checks: HealthCheckItem[];
}

export interface StackItem {
  name: string;
  category: 'framework' | 'language' | 'styling' | 'data' | 'infra' | 'testing' | 'tool';
  version?: string;
}

export interface RepoDeepData {
  languages: LanguageMap;
  tree: TreeItem[];
  truncated: boolean;
  commits: CommitInfo[];
  contributors: ContributorInfo[];
  manifests: Record<string, string>;
  health: HealthReport;
  stack: StackItem[];
  source: 'live' | 'cache' | 'showcase';
}

export interface UniversePayload {
  user: GitHubUser;
  repos: GitHubRepo[];
  source: 'live' | 'cache' | 'showcase';
  focusRepo?: string;
  deepSeeds?: Record<string, RepoDeepData>;
}

export interface RateLimitInfo {
  limit: number;
  remaining: number;
  resetAt: number;
  hasToken: boolean;
}

export type ClusterTone = 'blue' | 'green' | 'rose' | 'amber' | 'violet';

export interface DiagramActor {
  id: string;
  label: string;
  x: number;
  y: number;
  r: number;
  targetNodeId: string;
  edgeLabel: string;
}

export interface DiagramCluster {
  id: string;
  title: string;
  tone: ClusterTone;
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface DiagramNode {
  id: string;
  clusterId: string;
  label: string;
  fileHint: string;
  x: number;
  y: number;
  width: number;
  height: number;
  color: string;
  files: string[];
}

export interface DiagramEdge {
  id: string;
  from: string;
  to: string;
  label?: string;
  dashed?: boolean;
}

export interface MindmapNode {
  id: string;
  label: string;
  count: number;
  color: string;
  files: string[];
  children?: MindmapNode[];
}

export interface DiagramGraph {
  actors: DiagramActor[];
  clusters: DiagramCluster[];
  nodes: DiagramNode[];
  edges: DiagramEdge[];
  width: number;
  height: number;
  mermaid: string;
  mindmap: MindmapNode[];
  summary: string;
  aiPowered: boolean;
}

export interface AiClusterSpec {
  id: string;
  title: string;
  tone: ClusterTone;
}

export interface AiNodeSpec {
  id: string;
  clusterId: string;
  label: string;
  fileHint: string;
  files: string[];
}

export interface AiEdgeSpec {
  from: string;
  to: string;
  label: string;
}

export interface AiRepoAnalysis {
  model: string;
  summary: string;
  architecturePattern: string;
  highlights: string[];
  risks: string[];
  actors: { label: string; targetNodeId: string; edgeLabel: string }[];
  clusters: AiClusterSpec[];
  nodes: AiNodeSpec[];
  edges: AiEdgeSpec[];
  generatedAt: number;
}

export interface DnaAxes {
  frontendCraft: number;
  backendInfra: number;
  openSourceImpact: number;
  codeDiversity: number;
  shippingCadence: number;
}

export interface DnaProfile {
  rpgClass: string;
  titleBadge: string;
  level: number;
  xpProgress: number;
  axes: DnaAxes;
  topLanguages: { name: string; count: number; pct: number; color: string }[];
  totalStars: number;
  totalForks: number;
  avgHealthEstimate: number;
  roasts: string[];
  praises: string[];
}

export interface ToastMessage {
  id: string;
  type: 'info' | 'success' | 'warning' | 'error';
  title: string;
  description?: string;
}
